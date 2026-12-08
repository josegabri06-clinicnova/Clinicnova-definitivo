import { NextRequest, NextResponse } from "next/server";
import { requireClinicUser, getServiceClient, authErrorResponse } from "@/lib/server-auth";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

function esDoctor(rol: string) {
  const r = (rol || "").toLowerCase();
  return r.includes("doctor") || r.includes("dentista") || r.includes("especialista");
}

/** Configuración del asistente IA del bot de WhatsApp de la clínica del usuario. */
export async function GET(request: NextRequest) {
  try {
    const user = await requireClinicUser(request);
    const { data, error } = await getServiceClient()
      .from("clinicas")
      .select("asistente_ia_activo, asistente_ia_info, asistente_ia_derivar_minutos")
      .eq("id_clinica", user.clinicId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return NextResponse.json({
      success: true,
      config: {
        activo: Boolean(data?.asistente_ia_activo),
        info: data?.asistente_ia_info || "",
        derivar_minutos: data?.asistente_ia_derivar_minutos || 240,
      },
      api_configurada: Boolean(process.env.ANTHROPIC_API_KEY),
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireClinicUser(request);
    if (!user.isSuperAdmin && esDoctor(user.role)) {
      return NextResponse.json({ success: false, error: "Solo la dirección de la clínica puede cambiar el asistente." }, { status: 403 });
    }
    const body = await request.json();
    const update = {
      asistente_ia_activo: Boolean(body.activo),
      asistente_ia_info: String(body.info || "").slice(0, 6000) || null,
      asistente_ia_derivar_minutos: Math.max(15, Math.min(1440, Number(body.derivar_minutos) || 240)),
      updated_at: new Date().toISOString(),
    };
    const { error } = await getServiceClient().from("clinicas").update(update).eq("id_clinica", user.clinicId);
    if (error) throw new Error(error.message);
    await writeAudit(request, user, {
      accion: update.asistente_ia_activo ? "asistente_ia_activado" : "asistente_ia_desactivado",
      entidad: "clinica",
      entidadId: user.clinicId,
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    return authErrorResponse(err);
  }
}
