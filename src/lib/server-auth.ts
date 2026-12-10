import { NextRequest } from "next/server";
import { leerPerfil } from "./pin";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { isSuperAdminEmail } from "@/utils/superadmin";

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fgsxxowrwpbrotmwedrs.supabase.co";
const anonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "sb_publishable_BtMhTCH2nJQbriicNp5dcA_SVrXRtHD";

let adminClientSingleton: SupabaseClient | null = null;

/**
 * Cliente de servidor con privilegios (service role). Obligatorio para las tablas nuevas
 * (presupuestos, audit_log), que tienen RLS activado.
 */
export function getServiceClient(): SupabaseClient {
  if (!adminClientSingleton) {
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!serviceKey) {
      console.warn("[ServerAuth] ⚠️ SUPABASE_SERVICE_ROLE_KEY no está configurada: las tablas con RLS rechazarán las operaciones.");
    }
    adminClientSingleton = createClient(supabaseUrl, serviceKey || anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return adminClientSingleton;
}

export interface ClinicUser {
  userId: string;
  email: string;
  clinicId: number;
  role: string;
  isSuperAdmin: boolean;
  profileName: string | null;
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.status = status;
  }
}

/**
 * Verifica el JWT de Supabase enviado en `Authorization: Bearer <token>` y resuelve la clínica del usuario.
 * - Usuarios normales: su clínica en usuarios_clinica o trabajadores_v2 (no pueden elegir otra).
 * - SuperAdmin: puede indicar la clínica con la cabecera `x-clinic-id`.
 */
export async function requireClinicUser(request: NextRequest): Promise<ClinicUser> {
  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) throw new AuthError("Sesión no válida: falta el token de acceso.");

  const admin = getServiceClient();
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData?.user) throw new AuthError("Sesión caducada o no válida.");

  const user = userData.user;
  const email = (user.email || "").toLowerCase().trim();
  // Solo se confía en el correo (superadmin, doctor dado de alta por email) si está verificado:
  // así nadie puede hacerse pasar por otro registrando su dirección sin confirmarla.
  const emailVerificado = Boolean(user.email_confirmed_at);

  // MFA en el servidor: si el usuario tiene un segundo factor verificado, la sesión debe ser aal2.
  // Antes solo lo comprobaba la pantalla, y con el token de la contraseña se podía llamar a la API.
  const tieneMfa = (user.factors || []).some((f) => f.status === "verified");
  if (tieneMfa && nivelSesion(token) !== "aal2") {
    throw new AuthError("Completa la verificación en dos pasos para continuar.", 401);
  }

  const { data: membership } = await admin
    .from("usuarios_clinica")
    .select("id_clinica, rol")
    .eq("user_id", user.id)
    .maybeSingle();

  const isSuper = (emailVerificado && isSuperAdminEmail(email)) || membership?.rol === "superadmin";
  const requestedClinic = Number(request.headers.get("x-clinic-id") || "");

  let clinicId: number | null = null;
  let role = membership?.rol || "";

  if (isSuper && requestedClinic > 0) {
    clinicId = requestedClinic;
  } else if (membership?.id_clinica) {
    clinicId = Number(membership.id_clinica);
  } else if (email && emailVerificado) {
    const { data: worker } = await admin
      .from("trabajadores_v2")
      .select("id_clinica, rol")
      .eq("email", email)
      .maybeSingle();
    if (worker?.id_clinica) {
      clinicId = Number(worker.id_clinica);
      role = role || worker.rol || "doctor";
    }
  }

  if (!clinicId && isSuper) clinicId = 1;
  if (!clinicId) throw new AuthError("Tu usuario no está vinculado a ninguna clínica.", 403);

  return {
    userId: user.id,
    email,
    clinicId,
    role: isSuper ? "superadmin" : role || "admin",
    isSuperAdmin: isSuper,
    profileName: request.headers.get("x-profile-name"),
  };
}

/** Nivel de autenticación (aal1 / aal2) que indica el JWT de Supabase, ya validado por getUser. */
function nivelSesion(token: string): string {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1] || "", "base64url").toString());
    return String(payload?.aal || "aal1");
  } catch {
    return "aal1";
  }
}

export function getRequestIp(request: Request): string {
  return (
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "desconocida"
  );
}

export function authErrorResponse(err: unknown) {
  if (err instanceof AuthError) {
    return Response.json({ success: false, error: err.message }, { status: err.status });
  }
  console.error("[API] Error inesperado:", err);
  // No se devuelven detalles internos (consultas, tablas, claves) al navegador
  return Response.json({ success: false, error: "Error interno. Inténtalo de nuevo." }, { status: 500 });
}

/**
 * Clínica sobre la que puede actuar el usuario. El superadmin puede indicar cualquier clínica
 * (p. ej. al dar de alta una nueva); el resto solo la suya.
 */
export function clinicaPermitida(user: ClinicUser, pedida?: unknown): number {
  const n = Number(pedida);
  if (!pedida || !Number.isInteger(n) || n <= 0) return user.clinicId;
  if (user.isSuperAdmin || n === Number(user.clinicId)) return n;
  throw new AuthError("No tienes acceso a esa clínica.", 403);
}

/**
 * Solo la dirección de la clínica (o el superadmin) puede cambiar su configuración.
 * Como la cuenta de la clínica es compartida por perfiles, se exige además el perfil de
 * Director firmado por el servidor al entrar con su PIN (cabecera x-profile-token).
 */
export function exigirDireccion(
  user: ClinicUser,
  request: NextRequest,
  mensaje = "Entra como Director General (con su PIN) para hacer este cambio.",
): void {
  if (user.isSuperAdmin) return;
  const rol = (user.role || "").toLowerCase();
  const perfil = leerPerfil(request.headers.get("x-profile-token"), user.userId, user.clinicId);
  if (rol.includes("doctor") || rol.includes("dentista") || rol.includes("especialista") || perfil?.tipo !== "admin") {
    throw new AuthError(mensaje, 403);
  }
}
