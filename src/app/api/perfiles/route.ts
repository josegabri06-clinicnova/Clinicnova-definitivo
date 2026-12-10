import { limitarPorIp } from "@/lib/rate-limit";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireClinicUser, getServiceClient, authErrorResponse, AuthError, type ClinicUser } from "@/lib/server-auth";
import { writeAudit } from "@/lib/audit";
import { getDoctorPalette } from "@/lib/doctor-palette";
import {
  PIN_RE,
  BLOQUEO_MINUTOS,
  motivoPinDebil,
  generarPinSeguro,
  cifrarPin,
  comprobarPin,
  minutosBloqueo,
  registrarFallo,
  firmarPerfil,
  leerPerfil,
  type EstadoPin,
} from "@/lib/pin";
import { leerPin, leerPinesDoctores, guardarEstadoPin, fijarPinDoctor, pinAntiguo } from "@/lib/pines-store";

/**
 * /api/perfiles — selector de perfiles del terminal de la clínica.
 *
 * GET  → perfiles: Director General y doctores activos (si tienen PIN y si están bloqueados).
 * POST → { accion }:
 *   entrar_director           { pin }
 *   entrar_director_password  { password }  (sin PIN creado o PIN olvidado; también desbloquea)
 *   configurar_pin_director   { pin }       (requiere perfil de Director firmado)
 *   entrar_doctor             { id_trabajador, pin }
 *   cambiar_pin_doctor        { id_trabajador, pin? } (Director o el propio doctor; sin pin → se genera)
 */

function nombreVisible(nombre: string): string {
  const n = (nombre || "").trim();
  return /^(Dr|Dra|👨‍⚕️|👩‍⚕️)/.test(n) ? n : `Dr. ${n}`;
}

function bloqueado(minutos: number) {
  return NextResponse.json(
    { success: false, bloqueadoMinutos: minutos, error: `Demasiados intentos. Vuelve a probar en ${minutos} min.` },
    { status: 429 }
  );
}

function pinIncorrecto(quedan: number) {
  return NextResponse.json(
    { success: false, quedan, error: `PIN incorrecto. Te ${quedan === 1 ? "queda 1 intento" : `quedan ${quedan} intentos`}.` },
    { status: 401 }
  );
}

function perfilDirector(user: ClinicUser) {
  return {
    type: "admin" as const,
    id: 0,
    nombre: "Director General",
    displayName: "Director General",
    especialidad: "Dirección y administración",
    rol: "admin",
    token: firmarPerfil({ uid: user.userId, clinica: user.clinicId, tipo: "admin", id: 0 }),
  };
}

/** Comprueba la contraseña de la cuenta de la clínica sin tocar la sesión del terminal. */
async function passwordCorrecta(email: string | null, userId: string, password: string): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!email || !url || !anon || !password) return false;
  const client = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || data.user?.id !== userId) return false;
  // Cerrar solo la sesión que acabamos de abrir para comprobarla
  await client.auth.signOut({ scope: "local" }).catch(() => undefined);
  return true;
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireClinicUser(request);
    const db = getServiceClient();

    const [{ data: clinica }, director, pinesDoctores, { data: workers, error }] = await Promise.all([
      db.from("clinicas").select("nombre_clinica").eq("id_clinica", user.clinicId).maybeSingle(),
      leerPin(user.clinicId, "director", 0),
      leerPinesDoctores(user.clinicId),
      db.from("trabajadores_v2").select("*").eq("id_clinica", user.clinicId).order("nombre", { ascending: true }),
    ]);
    if (error) throw error;

    const doctores = (workers || [])
      .filter((w) => w.activo !== false)
      .map((w) => {
        const estado = pinesDoctores.porId.get(Number(w.id_trabajador));
        return {
          id_trabajador: w.id_trabajador,
          nombre: w.nombre,
          displayName: nombreVisible(w.nombre),
          especialidad: w.especialidad || "Odontología general",
          palette: getDoctorPalette(w.id_trabajador),
          tienePin: Boolean(estado?.hash || pinAntiguo(w)),
          bloqueadoMinutos: minutosBloqueo(estado),
        };
      });

    return NextResponse.json({
      success: true,
      clinica: clinica?.nombre_clinica || "",
      director: {
        tienePin: Boolean(director.estado?.hash),
        bloqueadoMinutos: minutosBloqueo(director.estado),
        migracionPendiente: !director.disponible,
      },
      doctores,
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function POST(request: NextRequest) {
  const limitado = await limitarPorIp(request, "perfiles-pin", 30, 600);
  if (limitado) return limitado;
  try {
    const user = await requireClinicUser(request);
    const db = getServiceClient();
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const accion = String(body.accion || "");
    const pin = String(body.pin ?? "").trim();
    const perfil = leerPerfil(request.headers.get("x-profile-token"), user.userId, user.clinicId);

    // ------------------------------------------------------------------ Director
    if (accion === "entrar_director") {
      const { disponible, estado } = await leerPin(user.clinicId, "director", 0);
      if (!disponible || !estado?.hash) {
        return NextResponse.json({ success: false, sinPin: true, error: "El Director aún no tiene PIN. Créalo con la contraseña de la cuenta." }, { status: 409 });
      }
      const min = minutosBloqueo(estado);
      if (min > 0) return bloqueado(min);

      if (!comprobarPin(pin, estado.hash)) {
        const { quedan, ...nuevo } = registrarFallo(estado);
        await guardarEstadoPin(user.clinicId, "director", 0, nuevo);
        await writeAudit(request, user, { accion: "pin_director_incorrecto", entidad: "perfil", detalle: { quedan } });
        return quedan === 0 ? bloqueado(BLOQUEO_MINUTOS) : pinIncorrecto(quedan);
      }
      if (estado.intentos) await guardarEstadoPin(user.clinicId, "director", 0, { ...estado, intentos: 0, bloqueado_hasta: null });
      await writeAudit(request, user, { accion: "entrar_como_director", entidad: "perfil" });
      return NextResponse.json({ success: true, perfil: perfilDirector(user) });
    }

    if (accion === "entrar_director_password") {
      const ok = await passwordCorrecta(user.email, user.userId, String(body.password || ""));
      if (!ok) {
        await writeAudit(request, user, { accion: "password_director_incorrecta", entidad: "perfil" });
        return NextResponse.json({ success: false, error: "La contraseña no es correcta." }, { status: 401 });
      }
      const { disponible, estado } = await leerPin(user.clinicId, "director", 0);
      // Quien demuestra la contraseña de la cuenta desbloquea el PIN del Director
      if (estado && (estado.intentos || estado.bloqueado_hasta)) {
        await guardarEstadoPin(user.clinicId, "director", 0, { ...estado, intentos: 0, bloqueado_hasta: null });
      }
      await writeAudit(request, user, { accion: "entrar_como_director_con_password", entidad: "perfil" });
      return NextResponse.json({ success: true, perfil: perfilDirector(user), migracionPendiente: !disponible });
    }

    if (accion === "configurar_pin_director") {
      if (perfil?.tipo !== "admin" && !user.isSuperAdmin) throw new AuthError("Entra como Director para cambiar su PIN.", 403);
      const motivo = motivoPinDebil(pin);
      if (motivo) return NextResponse.json({ success: false, error: motivo }, { status: 400 });
      const ok = await guardarEstadoPin(user.clinicId, "director", 0, {
        hash: cifrarPin(pin),
        intentos: 0,
        bloqueado_hasta: null,
        actualizado_at: new Date().toISOString(),
      });
      if (!ok) {
        return NextResponse.json({ success: false, error: "Falta ejecutar la actualización de la base de datos (tabla pines_acceso)." }, { status: 503 });
      }
      await writeAudit(request, user, { accion: "pin_director_cambiado", entidad: "perfil" });
      return NextResponse.json({ success: true });
    }

    // ------------------------------------------------------------------ Doctores
    if (accion !== "entrar_doctor" && accion !== "cambiar_pin_doctor") {
      return NextResponse.json({ success: false, error: "Acción no reconocida." }, { status: 400 });
    }

    const idTrabajador = Number(body.id_trabajador);
    if (!Number.isInteger(idTrabajador) || idTrabajador <= 0) {
      return NextResponse.json({ success: false, error: "Doctor no válido." }, { status: 400 });
    }
    const { data: w, error } = await db
      .from("trabajadores_v2")
      .select("*")
      .eq("id_trabajador", idTrabajador)
      .eq("id_clinica", user.clinicId)
      .maybeSingle();
    if (error) throw error;
    if (!w || w.activo === false) return NextResponse.json({ success: false, error: "Doctor no encontrado en esta clínica." }, { status: 404 });

    if (accion === "entrar_doctor") {
      const { disponible, estado } = await leerPin(user.clinicId, "doctor", idTrabajador);
      const actual: EstadoPin = estado || { intentos: 0, bloqueado_hasta: null };
      const min = minutosBloqueo(actual);
      if (min > 0) return bloqueado(min);

      const antiguo = pinAntiguo(w);
      if (!actual.hash && !antiguo) {
        return NextResponse.json({ success: false, sinPin: true, error: "Este doctor aún no tiene PIN. Pídeselo a la dirección." }, { status: 409 });
      }
      const valido = PIN_RE.test(pin) && (actual.hash ? comprobarPin(pin, actual.hash) : antiguo === pin);

      if (!valido) {
        if (disponible) {
          const { quedan, ...nuevo } = registrarFallo(actual);
          await guardarEstadoPin(user.clinicId, "doctor", idTrabajador, nuevo);
          return quedan === 0 ? bloqueado(BLOQUEO_MINUTOS) : pinIncorrecto(quedan);
        }
        return NextResponse.json({ success: false, error: "PIN incorrecto." }, { status: 401 });
      }

      // Correcto: si venía de un PIN antiguo en claro, se pasa ahora a la tabla cifrada
      if (!actual.hash && disponible) await fijarPinDoctor(user.clinicId, idTrabajador, pin);
      else if (actual.intentos) await guardarEstadoPin(user.clinicId, "doctor", idTrabajador, { ...actual, intentos: 0, bloqueado_hasta: null });
      await writeAudit(request, user, { accion: "entrar_como_doctor", entidad: "trabajador", entidadId: idTrabajador });

      return NextResponse.json({
        success: true,
        perfil: {
          type: "doctor",
          id: w.id_trabajador,
          nombre: w.nombre,
          displayName: nombreVisible(w.nombre),
          especialidad: w.especialidad || "Odontología general",
          rol: "doctor",
          palette: getDoctorPalette(w.id_trabajador),
          token: firmarPerfil({ uid: user.userId, clinica: user.clinicId, tipo: "doctor", id: w.id_trabajador }),
        },
      });
    }

    // cambiar_pin_doctor: Director, o el propio doctor
    const autorizado = user.isSuperAdmin || perfil?.tipo === "admin" || (perfil?.tipo === "doctor" && perfil.id === idTrabajador);
    if (!autorizado) throw new AuthError("Solo la dirección (o el propio doctor) puede cambiar este PIN.", 403);

    const nuevoPin = pin || generarPinSeguro();
    const motivo = motivoPinDebil(nuevoPin);
    if (motivo) return NextResponse.json({ success: false, error: motivo }, { status: 400 });

    const modo = await fijarPinDoctor(user.clinicId, idTrabajador, nuevoPin);
    await writeAudit(request, user, { accion: "pin_doctor_cambiado", entidad: "trabajador", entidadId: idTrabajador, detalle: { modo } });
    // Se devuelve una sola vez para que la dirección se lo comunique al doctor
    return NextResponse.json({ success: true, pin: nuevoPin });
  } catch (err) {
    return authErrorResponse(err);
  }
}
