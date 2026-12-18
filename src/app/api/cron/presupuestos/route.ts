import { NextRequest, NextResponse } from "next/server";
import { secretoIgual } from "@/lib/meta-signature";
import { getServiceClient } from "@/lib/server-auth";
import { writeAudit } from "@/lib/audit";
import { getActiveAutomatedClinicIds } from "@/lib/supabase";
import { enviarPresupuestoWhatsApp, calcularProximoRecordatorio, Presupuesto } from "@/lib/presupuestos";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Cron diario: recordatorios automáticos de presupuestos pendientes (a los 3, 7 y 15 días del envío)
 * y caducidad de los que superan su fecha de validez.
 * Vercel Cron envía `Authorization: Bearer <CRON_SECRET>` cuando la variable está configurada.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || !secretoIgual(auth, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getServiceClient();
  const nowIso = new Date().toISOString();
  const hoy = nowIso.slice(0, 10);

  const { data: due, error } = await db
    .from("presupuestos")
    .select("*")
    .in("estado", ["enviado", "visto"])
    .not("proximo_recordatorio_at", "is", null)
    .lte("proximo_recordatorio_at", nowIso)
    .order("proximo_recordatorio_at", { ascending: true })
    .limit(100);

  if (error) {
    console.error("[Cron Presupuestos] Error consultando pendientes:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const resultados: Array<{ id: number; resultado: string }> = [];
  const activeClinicIds = await getActiveAutomatedClinicIds();

  for (const p of (due || []) as Presupuesto[]) {
    if (!activeClinicIds.has(Number(p.id_clinica || 1))) {
      resultados.push({ id: p.id, resultado: "omitido_automatizacion_desactivada" });
      continue;
    }
    if (p.valido_hasta && p.valido_hasta < hoy) {
      await db.from("presupuestos").update({ estado: "caducado", proximo_recordatorio_at: null, updated_at: nowIso }).eq("id", p.id);
      resultados.push({ id: p.id, resultado: "caducado" });
      continue;
    }

    const envio = await enviarPresupuestoWhatsApp(p, "recordatorio");
    const enviados = (p.recordatorios_enviados || 0) + (envio.ok ? 1 : 0);
    // Si falla, se reintenta mañana; si va bien, se programa el siguiente (o ninguno).
    const proximo = envio.ok
      ? calcularProximoRecordatorio(p.enviado_at || nowIso, enviados)
      : new Date(Date.now() + 86400000).toISOString();

    await db
      .from("presupuestos")
      .update({
        recordatorios_enviados: enviados,
        ultimo_recordatorio_at: envio.ok ? nowIso : p.ultimo_recordatorio_at,
        proximo_recordatorio_at: proximo,
        updated_at: nowIso,
      })
      .eq("id", p.id);

    if (envio.ok) {
      await writeAudit(null, { clinicId: p.id_clinica }, {
        accion: "recordatorio_presupuesto_automatico",
        entidad: "presupuesto",
        entidadId: p.id,
        detalle: { numero: p.numero, recordatorio: enviados, canal: envio.canal },
      });
    }
    resultados.push({ id: p.id, resultado: envio.ok ? `recordatorio_${enviados}` : `error: ${envio.error}` });
  }

  return NextResponse.json({ success: true, procesados: resultados.length, resultados });
}
