import { NextRequest, NextResponse } from "next/server";
import {
  sendTextMessage,
  sendOfficialConfirmationTemplate,
  sendOfficialModificationTemplate,
  sendOfficialCancellationTemplate,
} from "@/lib/whatsapp";
import { createCalendarAppointment, deleteCalendarAppointment } from "@/lib/google-calendar";
import { getCalendarIntegrationLinks } from "@/lib/calendar-links";
import { sendAppointmentConfirmation48h } from "@/lib/bot-engine";
import { getAppointmentById, mark48hReminderSent } from "@/lib/supabase";
import { DateTime } from "luxon";

function normalizePhoneNumber(rawPhone: string): string | null {
  if (!rawPhone) return null;
  let digits = rawPhone.replace(/\D/g, "");
  if (!digits) return null;

  // Si empieza por 00, quitar los 00
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }

  // Si es un número español móvil (9 dígitos empezando por 6 o 7)
  if (digits.length === 9 && (digits.startsWith("6") || digits.startsWith("7"))) {
    digits = `34${digits}`;
  }

  return digits;
}

function formatSpanishDate(isoDateOrString: string): string {
  try {
    const dt = DateTime.fromISO(isoDateOrString, { zone: "Europe/Madrid" });
    if (dt.isValid) {
      const days = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
      const months = [
        "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
        "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
      ];
      const dayName = days[dt.weekday % 7];
      const monthName = months[dt.month - 1];
      return `${dayName}, ${dt.day} de ${monthName} de ${dt.year}`;
    }
  } catch (e) {
    // fallback
  }
  return isoDateOrString;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      action, // 'create' | 'update' | 'cancel' | 'status_change'
      patientName,
      phone,
      date,
      hora,
      motivo,
      doctor,
      clinicName = "ClinicNova",
      status,
      calendarEventId
    } = body;

    const normalizedPhone = normalizePhoneNumber(phone);
    const dateFormatted = formatSpanishDate(date);
    const timeFormatted = hora || "10:00";
    const treatmentFormatted = motivo || "Consulta General";
    const doctorFormatted = doctor ? ` (${doctor})` : "";

    let whatsappSent = false;
    let whatsappResponse: any = null;
    let messageText = "";

    const appointmentId = body.id || body.id_cita;
    const startIso = date && hora ? `${date}T${hora}:00` : "";
    const calLinks = startIso ? getCalendarIntegrationLinks({
      id: appointmentId,
      title: `Cita en ${clinicName}${doctor ? ` - ${doctor}` : ""}`,
      description: `Cita para ${patientName || "Paciente"}.\nConsulta: ${treatmentFormatted}.\nClínica: ${clinicName}`,
      location: clinicName,
      startIso,
    }) : null;

    // Si la acción es disparar recordatorio interactivo o el estado es Pendiente
    if (action === "send_reminder_48h" || status === "Pendiente") {
      let apptRecord = null;
      if (appointmentId) {
        apptRecord = await getAppointmentById(String(appointmentId));
      }
      if (!apptRecord) {
        apptRecord = {
          id: String(appointmentId || Date.now()),
          patient_name: patientName || "Paciente",
          patient_phone: normalizedPhone || phone || "",
          appointment_date: date || "",
          start_time: date && hora ? `${date}T${hora}:00` : "",
          end_time: date && hora ? `${date}T${hora}:00` : "",
          doctor_name: doctor || "Especialista",
          reason: motivo || "Consulta",
          id_clinica: 1,
        } as any;
      }

      const resMeta = await sendAppointmentConfirmation48h(apptRecord);
      if (appointmentId) {
        await mark48hReminderSent(String(appointmentId));
      }

      return NextResponse.json({
        success: true,
        whatsappSent: true,
        message: "Mensaje de confirmación interactivo con botones [Confirmar / Cancelar] enviado con éxito",
        metaResponse: resMeta,
      });
    }

    // Construir mensaje según la acción
    if (action === "create" || (action === "status_change" && (status === "Confirmada" || status === "Pendiente"))) {
      messageText = `¡Hola ${patientName || "estimado/a paciente"}! 👋 Te confirmamos que tu cita en ${clinicName} ha sido agendada con éxito:

📅 Fecha: ${dateFormatted}
⏰ Hora: ${timeFormatted}h
👨‍⚕️ Consulta: ${treatmentFormatted}${doctorFormatted}

📍 Te esperamos en la clínica.

${calLinks ? `${calLinks.whatsAppSnippet}\n\n` : ""}Te enviaremos un recordatorio antes de tu visita. Si necesitas modificarla o tienes alguna duda, puedes responder directamente a este WhatsApp. ¡Muchas gracias!`;
    } else if (action === "update") {
      messageText = `¡Hola ${patientName || "estimado/a paciente"}! 🔄 Te confirmamos que tu cita en ${clinicName} ha sido modificada:

📅 Nueva Fecha: ${dateFormatted}
⏰ Nueva Hora: ${timeFormatted}h
👨‍⚕️ Consulta: ${treatmentFormatted}${doctorFormatted}

${calLinks ? `${calLinks.whatsAppSnippet}\n\n` : ""}Tu agenda ha sido actualizada correctamente en nuestro sistema. Si necesitas cualquier otro cambio, respóndenos a este mensaje. ¡Hasta pronto!`;
    } else if (action === "cancel" || status === "Cancelada") {
      messageText = `¡Hola ${patientName || "estimado/a paciente"}! ❌ Te confirmamos que tu cita del ${dateFormatted} a las ${timeFormatted}h en ${clinicName} ha sido cancelada correctamente.

Si deseas reagendarla para otro día o consultar nuevos huecos disponibles con nuestros doctores, solo dinos qué fecha te viene bien por este chat. ¡Un saludo cordial!`;
    }

    // Enviar WhatsApp si hay número de teléfono válido con Plantilla Oficial aprobada
    if (normalizedPhone) {
      console.log(`[Citas Notify API] 📱 Enviando WhatsApp a ${normalizedPhone} para acción '${action}'...`);

      if (action === "create" || (action === "status_change" && status === "Confirmada")) {
        try {
          whatsappResponse = await sendOfficialConfirmationTemplate({
            to: normalizedPhone,
            patientName: patientName || "Paciente",
            clinicName: clinicName || "Clínica ClinicNova",
            date: dateFormatted,
            time: `${timeFormatted} h`,
            service: `${treatmentFormatted}${doctorFormatted}`,
          });
        } catch (e) {
          console.warn("[Citas Notify API] Error plantilla confirmacion_cita:", e);
        }
      } else if (action === "update") {
        try {
          whatsappResponse = await sendOfficialModificationTemplate({
            to: normalizedPhone,
            patientName: patientName || "Paciente",
            clinicName: clinicName || "Clínica ClinicNova",
            date: dateFormatted,
            time: `${timeFormatted} h`,
            service: `${treatmentFormatted}${doctorFormatted}`,
          });
        } catch (e) {
          console.warn("[Citas Notify API] Error plantilla modificacion_cita:", e);
        }
      } else if (action === "cancel" || status === "Cancelada") {
        try {
          whatsappResponse = await sendOfficialCancellationTemplate({
            to: normalizedPhone,
            patientName: patientName || "Paciente",
            date: dateFormatted,
            time: `${timeFormatted} h`,
            clinicName: clinicName || "Clínica ClinicNova",
          });
        } catch (e) {
          console.warn("[Citas Notify API] Error plantilla cancelacion_cita:", e);
        }
      }

      // Fallback a texto si la plantilla fallase
      if (!whatsappResponse || whatsappResponse.error) {
        whatsappResponse = await sendTextMessage(normalizedPhone, messageText);
      }

      whatsappSent = !!(whatsappResponse && (whatsappResponse.messages || whatsappResponse.id) && !whatsappResponse.error);
      if (!whatsappSent) {
        console.warn("[Citas Notify API] ⚠️ Respuesta de Meta API:", whatsappResponse);
      } else {
        console.log("[Citas Notify API] ✅ WhatsApp enviado con éxito");
      }
    } else {
      console.log("[Citas Notify API] ℹ️ No se envió WhatsApp: teléfono no provisto o no normalizable.");
    }

    // Opcional: Sincronizar con Google Calendar
    let newCalendarId = calendarEventId || null;
    try {
      if (action === "create" && date && hora) {
        const startIso = `${date}T${hora}:00`;
        const endDt = DateTime.fromISO(startIso).plus({ minutes: 30 });
        newCalendarId = await createCalendarAppointment({
          patientName: patientName || "Paciente",
          patientPhone: normalizedPhone || phone || "",
          startIso: `${startIso}+02:00`,
          endIso: `${endDt.toISODate()}T${endDt.toFormat("HH:mm:ss")}+02:00`,
          notes: `Cita creada desde el panel de control: ${treatmentFormatted}`,
        });
      } else if (action === "cancel" && calendarEventId) {
        await deleteCalendarAppointment(calendarEventId);
      }
    } catch (gcalErr) {
      console.warn("[Citas Notify API] ⚠️ Error sincronizando con Google Calendar:", gcalErr);
    }

    return NextResponse.json({
      success: true,
      whatsappSent,
      normalizedPhone,
      messageSent: messageText,
      calendarEventId: newCalendarId,
      metaResponse: whatsappResponse
    });
  } catch (error: any) {
    console.error("[Citas Notify API] ❌ Error en el endpoint:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Error interno al notificar cita" },
      { status: 500 }
    );
  }
}
