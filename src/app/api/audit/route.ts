import { NextRequest, NextResponse } from "next/server";
import { requireClinicUser, getServiceClient, authErrorResponse } from "@/lib/server-auth";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const ACCIONES_CLIENTE = new Set([
  "ver_ficha_paciente",
  "ver_historial_clinico",
  "ver_documento_paciente",
  "exportar_datos_paciente",
  "login",
  "logout",
  "mfa_activado",
  "mfa_desactivado",
]);

/** El panel registra aquí las consultas de datos de salud (apertura de ficha, historial, documentos...). */
export async function POST(request: NextRequest) {
  try {
    const user = await requireClinicUser(request);
    const body = await request.json().catch(() => ({}));
    const accion = String(body.accion || "");
    if (!ACCIONES_CLIENTE.has(accion)) {
      return NextResponse.json({ success: false, error: "Acción no registrable." }, { status: 400 });
    }
    const rawDetalle = body.detalle && typeof body.detalle === "object" ? body.detalle : {};
    const detalle = JSON.stringify(rawDetalle).length <= 2000 ? rawDetalle : { truncado: true };
    await writeAudit(request, user, {
      accion,
      entidad: body.entidad ? String(body.entidad) : undefined,
      entidadId: body.entidad_id ?? null,
      detalle,
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    return authErrorResponse(err);
  }
}

/** Consulta del registro de accesos (solo dirección / administradores). */
export async function GET(request: NextRequest) {
  try {
    const user = await requireClinicUser(request);
    const rol = (user.role || "").toLowerCase();
    if (!user.isSuperAdmin && (rol.includes("doctor") || rol.includes("dentista") || rol.includes("especialista"))) {
      return NextResponse.json({ success: false, error: "Solo la dirección de la clínica puede consultar el registro de accesos." }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    let query = getServiceClient()
      .from("audit_log")
      .select("id, user_email, perfil, accion, entidad, entidad_id, detalle, ip, created_at")
      .eq("id_clinica", user.clinicId)
      .order("created_at", { ascending: false })
      .limit(Math.min(1000, Number(searchParams.get("limit")) || 300));

    const entidad = searchParams.get("entidad");
    const entidadId = searchParams.get("entidad_id");
    const desde = searchParams.get("desde");
    const email = searchParams.get("email");
    if (entidad) query = query.eq("entidad", entidad);
    if (entidadId) query = query.eq("entidad_id", entidadId);
    if (desde && /^\d{4}-\d{2}-\d{2}/.test(desde)) query = query.gte("created_at", desde);
    if (email) query = query.ilike("user_email", `%${email.replace(/[%_]/g, "")}%`);

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return NextResponse.json({ success: true, registros: data || [] });
  } catch (err) {
    return authErrorResponse(err);
  }
}
