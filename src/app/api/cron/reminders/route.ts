import { NextRequest, NextResponse } from "next/server";
import {
  getAppointmentsNeeding48hReminder,
  getAppointmentsNeeding24hReminder,
  getAppointmentsNeedingReviewRequest,
  getAppointmentsNeeding3mRecall,
  mark48hReminderSent,
  mark24hReminderSent,
  markReviewRequestSent,
  mark3mRecallSent,
} from "@/lib/supabase";
import {
  sendAppointmentConfirmation48h,
  sendAppointmentReminder24h,
  sendPostVisitReviewRequest,
  send3MonthRecall,
} from "@/lib/bot-engine";

export const dynamic = "force-dynamic";

/**
 * Endpoint de Cron para automatizaciones de WhatsApp:
 * 1. Confirmación de asistencia 48h
 * 2. Recordatorio final de cita 24h
 * 3. Google Reviews Booster (Post-Visita ~2h después de la consulta)
 * 4. Recall automático trimestral (~3 meses sin cita activa)
 * Puede ser invocado automáticamente por Vercel Cron o mediante webhook / n8n
 */
export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get("authorization");
    const apiKeyHeader = request.headers.get("x-api-key");
    const searchParams = request.nextUrl.searchParams;
    const querySecret = searchParams.get("secret") || searchParams.get("apiKey") || searchParams.get("key");

    // Clave de seguridad oficial (Vercel Cron / Supabase pg_cron / Triggers autorizados)
    const expectedSecret = process.env.CRON_SECRET || "clinicnova_cron_sec_8f93a7c2e1b40d659a72e8f1";

    const isBearerValid = authHeader === `Bearer ${expectedSecret}`;
    const isApiKeyValid = apiKeyHeader === expectedSecret;
    const isQueryValid = querySecret === expectedSecret;

    if (!isBearerValid && !isApiKeyValid && !isQueryValid) {
      console.warn("[Cron Automation] ⚠️ Intento de acceso no autorizado al cron de recordatorios:", {
        ip: request.headers.get("x-forwarded-for") || "unknown",
        userAgent: request.headers.get("user-agent") || "unknown",
      });
      return NextResponse.json(
        { error: "Unauthorized: Token CRON_SECRET no válido o ausente." },
        { status: 401 }
      );
    }

    console.log("[Cron Automation] ⏰ Iniciando ejecutor de recordatorios, reseñas y recall de ClinicNova (Autorizado)...");

    const results48h: Array<{ id?: string; phone: string; status: string }> = [];
    const results24h: Array<{ id?: string; phone: string; status: string }> = [];
    const resultsReviews: Array<{ id?: string; phone: string; status: string }> = [];
    const resultsRecalls: Array<{ id?: string; phone: string; status: string }> = [];

    // 1. Política Oficial: Desactivado aviso de 48h para enviar un ÚNICO recordatorio a las 24h previas con botón
    // (Unificado a 24 horas para evitar saturar al paciente y maximizar ratio de confirmación)

    // 2. Procesar citas de 24h (Recordatorio final con detalles de fecha, hora y lugar)
    const appts24h = await getAppointmentsNeeding24hReminder();
    console.log(`[Cron Automation] ⏰ Citas pendientes de recordatorio final 24h: ${appts24h.length}`);

    for (const appt of appts24h) {
      if (!appt.patient_phone) continue;
      try {
        await sendAppointmentReminder24h(appt);
        if (appt.id) {
          await mark24hReminderSent(appt.id);
        }
        results24h.push({
          id: appt.id,
          phone: appt.patient_phone,
          status: "sent_24h",
        });
        console.log(`[Cron Automation] ✅ Recordatorio 24h enviado a ${appt.patient_phone} (Cita: ${appt.appointment_date})`);
      } catch (err: any) {
        console.error(`[Cron Automation] ❌ Error enviando 24h a ${appt.patient_phone}:`, err);
        results24h.push({
          id: appt.id,
          phone: appt.patient_phone,
          status: `error: ${err.message}`,
        });
      }
    }

    // 3. Google Reviews Booster (Post-Visita ~2h después de la cita finalizada)
    const apptsReviews = await getAppointmentsNeedingReviewRequest();
    console.log(`[Cron Automation] ⭐ Citas pendientes de reseña post-visita: ${apptsReviews.length}`);

    for (const appt of apptsReviews) {
      if (!appt.patient_phone) continue;
      try {
        await sendPostVisitReviewRequest(appt);
        if (appt.id) {
          await markReviewRequestSent(appt.id);
        }
        resultsReviews.push({
          id: appt.id,
          phone: appt.patient_phone,
          status: "sent_review_request",
        });
        console.log(`[Cron Automation] ✅ Solicitud de reseña enviada a ${appt.patient_phone}`);
      } catch (err: any) {
        console.error(`[Cron Automation] ❌ Error enviando reseña a ${appt.patient_phone}:`, err);
        resultsReviews.push({
          id: appt.id,
          phone: appt.patient_phone,
          status: `error: ${err.message}`,
        });
      }
    }

    // 4. Recall Trimestral Automático (~3 meses desde la última cita sin citas activas futuras)
    const apptsRecalls = await getAppointmentsNeeding3mRecall();
    console.log(`[Cron Automation] 🔄 Pacientes pendientes de recall 3 meses: ${apptsRecalls.length}`);

    for (const appt of apptsRecalls) {
      if (!appt.patient_phone) continue;
      try {
        await send3MonthRecall(appt);
        if (appt.id) {
          await mark3mRecallSent(appt.id);
        }
        resultsRecalls.push({
          id: appt.id,
          phone: appt.patient_phone,
          status: "sent_3m_recall",
        });
        console.log(`[Cron Automation] ✅ Recall 3 meses enviado a ${appt.patient_phone}`);
      } catch (err: any) {
        console.error(`[Cron Automation] ❌ Error enviando recall a ${appt.patient_phone}:`, err);
        resultsRecalls.push({
          id: appt.id,
          phone: appt.patient_phone,
          status: `error: ${err.message}`,
        });
      }
    }

    const sent24hCount = results24h.filter((r) => r.status === "sent_24h").length;
    const sentReviewsCount = resultsReviews.filter((r) => r.status === "sent_review_request").length;
    const sentRecallsCount = resultsRecalls.filter((r) => r.status === "sent_3m_recall").length;
    const totalComunicaciones = sent24hCount + sentReviewsCount + sentRecallsCount;

    if (totalComunicaciones > 0) {
      console.log(
        `[Cron Automation] 🚀 Total comunicaciones enviadas: ${totalComunicaciones} (Recordatorios 24h: ${sent24hCount}, Reseñas: ${sentReviewsCount}, Recalls 3m: ${sentRecallsCount})`
      );
    } else {
      console.log("[Cron Automation] ℹ️ Ejecución completada: No hubo comunicaciones pendientes en este ciclo.");
    }

    return NextResponse.json({
      success: true,
      total_sent: totalComunicaciones,
      reminders_48h: {
        status: "unificado_en_recordatorio_unico_24h",
        processed: 0,
        sent: 0,
        details: results48h,
      },
      reminders_24h: {
        processed: appts24h.length,
        sent: sent24hCount,
        details: results24h,
      },
      reviews_booster: {
        processed: apptsReviews.length,
        sent: sentReviewsCount,
        details: resultsReviews,
      },
      recalls_3m: {
        processed: apptsRecalls.length,
        sent: sentRecallsCount,
        details: resultsRecalls,
      },
      recalls_6m: {
        processed: apptsRecalls.length,
        sent: sentRecallsCount,
        details: resultsRecalls,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error("[Cron Automation] Error en el ejecutor de automatizaciones:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/**
 * Soporte para invocación segura mediante POST desde Supabase pg_cron (pg_net) o webhooks autorizados
 */
export async function POST(request: NextRequest) {
  return GET(request);
}
