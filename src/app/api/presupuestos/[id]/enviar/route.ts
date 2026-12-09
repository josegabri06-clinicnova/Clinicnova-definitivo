import { NextRequest, NextResponse } from "next/server";
import { requireClinicUser, getServiceClient, authErrorResponse } from "@/lib/server-auth";
import { writeAudit } from "@/lib/audit";
import { enviarPresupuestoWhatsApp, calcularProximoRecordatorio, Presupuesto } from "@/lib/presupuestos";

export const dynamic = "force-dynamic";

/** Envía (o reenvía) el presupuesto por WhatsApp. Un reenvío manual cuenta como recordatorio. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireClinicUser(request);
    const { id } = await params;
    if (!/^\d+$/.test(id)) return NextResponse.json({ success: false, error: "Id no válido." }, { status: 400 });

    const db = getServiceClient();
    const { data: p } = await db.from("presupuestos").select("*").eq("id", Number(id)).eq("id_clinica", user.clinicId).maybeSingle();
    if (!p) return NextResponse.json({ success: false, error: "Presupuesto no encontrado." }, { status: 404 });
    if (["aceptado", "rechazado", "caducado"].includes(p.estado)) {
      return NextResponse.json({ success: false, error: `El presupuesto ya está ${p.estado}.` }, { status: 400 });
    }

    const esPrimerEnvio = p.estado === "borrador";
    const envio = await enviarPresupuestoWhatsApp(p as Presupuesto, esPrimerEnvio ? "envio" : "recordatorio");
    if (!envio.ok) return NextResponse.json({ success: false, error: envio.error, canal: envio.canal }, { status: 502 });

    const now = new Date().toISOString();
    const update: Record<string, unknown> = { updated_at: now };
    if (esPrimerEnvio) {
      update.estado = "enviado";
      update.enviado_at = now;
      update.proximo_recordatorio_at = calcularProximoRecordatorio(now, 0);
    } else {
      const enviados = (p.recordatorios_enviados || 0) + 1;
      update.recordatorios_enviados = enviados;
      update.ultimo_recordatorio_at = now;
      update.proximo_recordatorio_at = calcularProximoRecordatorio(p.enviado_at || now, enviados);
    }
    const { data } = await db.from("presupuestos").update(update).eq("id", p.id).select("*").single();

    await writeAudit(request, user, {
      accion: esPrimerEnvio ? "enviar_presupuesto" : "reenviar_presupuesto",
      entidad: "presupuesto",
      entidadId: p.id,
      detalle: { numero: p.numero, canal: envio.canal },
    });
    return NextResponse.json({ success: true, presupuesto: data, canal: envio.canal });
  } catch (err) {
    return authErrorResponse(err);
  }
}
