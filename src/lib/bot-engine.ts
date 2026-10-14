import { DateTime } from "luxon";
import {
  supabase,
  saveConfirmedAppointment,
  updateAppointmentRecord,
  getUpcomingAppointments,
  getAppointmentById,
  confirmAttendance,
  getClinicByPhoneOrId,
  mapDoctorToWorkerId,
  mapWorkerIdToDoctorName,
  getWorkerNameById,
  getCalendarForWorker,
  getWorkersForClinic,
  getOrCreateSession,
  updateSession,
} from "./supabase";
import {
  createCalendarAppointment,
  updateCalendarAppointment,
  deleteCalendarAppointment,
  clearSlotsCache,
  getAvailableSlots,
} from "./google-calendar";
import {
  sendTextMessage,
  sendTemplateMessage,
  sendInteractiveButtons,
  sendInteractiveList,
  sendInteractiveFlowMessage,
  sendOfficialBookingTemplate,
  sendOfficialManageTemplate,
  sendOfficialConfirmation48hTemplate,
  sendOfficialReminder24hTemplate,
  sendOfficialReviewTemplate,
} from "./whatsapp";
import { getCalendarIntegrationLinks } from "./calendar-links";
import {
  getClientFlow,
  getClientTemplate,
  getClientWhatsAppConfig,
} from "./whatsapp-service";
import { FlowBookingData, FlowModifyData, AppointmentRecord } from "./types";
import {
  triggerSlotRecovery,
  handleClaimRecoveredSlot,
  handleDeclineRecoveredSlot,
} from "./slot-recovery";

const CLINIC_TIMEZONE = process.env.CLINIC_TIMEZONE || "Europe/Madrid";

export const BOOKING_FLOW_ID = process.env.META_BOOKING_FLOW_ID || "907815084924286";
export const MODIFY_FLOW_ID = process.env.META_MODIFY_FLOW_ID || "1479757553782418";

function parseFlowDate(rawDate: any, tz: string = CLINIC_TIMEZONE): string {
  if (!rawDate) {
    return DateTime.now().setZone(tz).plus({ days: 1 }).toISODate()!;
  }
  if (typeof rawDate === "number" || (/^\d+$/.test(String(rawDate)) && String(rawDate).length >= 10)) {
    const num = Number(rawDate);
    const ms = String(num).length === 10 ? num * 1000 : num;
    const dt = DateTime.fromMillis(ms, { zone: tz });
    if (dt.isValid) return dt.toISODate()!;
  }
  const dt = DateTime.fromISO(String(rawDate), { zone: tz });
  if (dt.isValid) return dt.toISODate()!;

  return DateTime.now().setZone(tz).plus({ days: 1 }).toISODate()!;
}

/**
 * Enrutador principal de mensajes y eventos de WhatsApp
 */
export async function processIncomingMessage({
  from,
  patientName,
  text,
  buttonId,
  nfmReplyJson,
  phoneNumberId,
}: {
  from: string;
  patientName?: string;
  text?: string;
  buttonId?: string;
  nfmReplyJson?: string;
  phoneNumberId?: string;
}) {
  const normalizedText = (text || "").toLowerCase().trim();
  const normalizedButton = (buttonId || "").toLowerCase().trim();

  // Obtener o recuperar sesión del paciente
  const session = await getOrCreateSession(from, patientName);

  // Obtener la clínica correspondiente dinámicamente por phone_number_id
  const clinic = await getClinicByPhoneOrId(phoneNumberId);
  const targetPhoneId = phoneNumberId || clinic.phone_number_id;

  // 0. Si el usuario responde a una oferta del Motor Anti-Huecos (rec_yes_ / rec_no_ o botones de plantilla Meta)
  const isSlotAccept =
    normalizedButton.startsWith("rec_yes_") ||
    normalizedButton.includes("adelantar") ||
    normalizedButton.includes("si, adelantar") ||
    normalizedButton.includes("sí, adelantar") ||
    normalizedText.includes("adelantar") ||
    normalizedText.includes("adelantar cita") ||
    normalizedText.includes("adelantar mi cita") ||
    normalizedText === "si, adelantar" ||
    normalizedText === "sí, adelantar";

  const isSlotDecline =
    normalizedButton.startsWith("rec_no_") ||
    normalizedButton.includes("mantener") ||
    normalizedText.includes("mantener") ||
    normalizedText.includes("mantener mi cita") ||
    normalizedText.includes("mantener cita") ||
    normalizedText === "mantener";

  if (isSlotAccept) {
    let candidateCitaId: string | undefined;
    let claimToken: string | undefined;

    if (normalizedButton.startsWith("rec_yes_")) {
      const parts = buttonId!.split("_");
      candidateCitaId = parts[2];
      claimToken = parts.slice(3).join("_");
    } else if (supabase) {
      const normFrom = from.replace(/\D/g, "");
      const shortFrom = normFrom.startsWith("34") ? normFrom.slice(2) : normFrom;
      const fullWithPlus = `+${normFrom}`;

      // 1. Buscar si tiene oferta pendiente explícita en notas
      const { data: pendingCitas } = await supabase
        .from("citas_generadas_v2")
        .select("id_cita, notas")
        .or(`telefono.eq.${normFrom},telefono.eq.${shortFrom},telefono.eq.${fullWithPlus}`)
        .in("estado", ["Confirmada", "confirmada", "Pendiente", "pendiente"])
        .like("notas", "%[oferta_adelanto_pendiente:%")
        .order("id_cita", { ascending: false })
        .limit(1);

      if (pendingCitas && pendingCitas.length > 0) {
        candidateCitaId = String(pendingCitas[0].id_cita);
        const match = pendingCitas[0].notas?.match(/\[oferta_adelanto_pendiente:(.*?)\]/);
        if (match) claimToken = match[1];
      }

      // 2. Si no tiene el tag explícito en notas, buscar la cita activa más próxima del paciente
      if (!candidateCitaId) {
        const { data: userCitas } = await supabase
          .from("citas_generadas_v2")
          .select("id_cita, fecha")
          .or(`telefono.eq.${normFrom},telefono.eq.${shortFrom},telefono.eq.${fullWithPlus}`)
          .in("estado", ["Confirmada", "confirmada", "Pendiente", "pendiente"])
          .order("id_cita", { ascending: false })
          .limit(1);

        if (userCitas && userCitas.length > 0) {
          candidateCitaId = String(userCitas[0].id_cita);
        }
      }

      // 3. Si no tiene claimToken, reconstruirlo a partir del hueco cancelado más reciente
      if (!claimToken) {
        const { data: recentCancelled } = await supabase
          .from("citas_generadas_v2")
          .select("id_cita, fecha, id_trabajador, id_clinica")
          .in("estado", ["Cancelada", "cancelada", "CANCELLED", "cancelled"])
          .order("id_cita", { ascending: false })
          .limit(1);

        if (recentCancelled && recentCancelled.length > 0) {
          const cSlot = recentCancelled[0];
          const cDate = (cSlot.fecha || "").split("T")[0];
          const cTime = (cSlot.fecha || "").includes("T") ? cSlot.fecha.split("T")[1].slice(0, 5) : "11:30";
          claimToken = `slot_${cSlot.id_clinica || 1}_${cDate.replace(/-/g, "")}_${cTime.replace(/:/g, "")}_${cSlot.id_trabajador || 1}`;
        }
      }
    }

    if (candidateCitaId && claimToken) {
      return handleClaimRecoveredSlot({
        candidateCitaId,
        claimToken,
        fromPhone: from,
        targetPhoneId,
      });
    } else {
      console.warn(`[Bot Engine] isSlotAccept activo pero cita no localizada para ${from}. candidateCitaId: ${candidateCitaId}, claimToken: ${claimToken}`);
      return sendTextMessage(
        from,
        "Hemos recibido tu interés en adelantar tu cita. Estamos procesándolo con el equipo de recepción y te confirmaremos en unos instantes. ¡Muchas gracias!",
        targetPhoneId
      );
    }
  }

  if (isSlotDecline) {
    return handleDeclineRecoveredSlot({
      fromPhone: from,
      targetPhoneId,
    });
  }

  // 1. Si el usuario completó un Formulario nativo de WhatsApp (WhatsApp Flow - nfm_reply)
  if (nfmReplyJson) {
    try {
      const flowData = JSON.parse(nfmReplyJson);
      return handleFlowSubmission(from, flowData, targetPhoneId);
    } catch (error) {
      console.error("[Bot Engine] Error parseando JSON de WhatsApp Flow:", error);
      return sendTextMessage(
        from,
        "Hubo un error procesando tu solicitud desde el formulario. Por favor intenta de nuevo.",
        targetPhoneId
      );
    }
  }

  // 2. Si el usuario pulsa en un botón interactivo específico de cancelación (btn_cancelar_ID)
  const isCancelDirect = !!(buttonId && buttonId.startsWith("btn_cancelar_"));

  if (isCancelDirect) {
    const apptId = buttonId?.replace("btn_cancelar_", "") || "";
    let appt: AppointmentRecord | null = null;
    if (apptId && apptId !== buttonId && /^\d+$/.test(apptId)) {
      appt = await getAppointmentById(apptId);
    }
    if (!appt && session?.selectedAppointmentId) {
      const sessionAppt = await getAppointmentById(session.selectedAppointmentId);
      if (sessionAppt && sessionAppt.status !== "CANCELLED") {
        appt = sessionAppt;
      }
    }
    if (appt) {
      const apptDt = appt.start_time
        ? DateTime.fromISO(appt.start_time, { zone: clinic.timezone || CLINIC_TIMEZONE })
        : null;
      const nowClinic = DateTime.now().setZone(clinic.timezone || CLINIC_TIMEZONE);
      if (apptDt && apptDt.isValid && apptDt <= nowClinic.plus({ hours: 4 })) {
        return sendTextMessage(
          from,
          `⚠️ *Aviso de Anulación — ${clinic.nombre_clinica}*\n\n` +
          `Tu cita está programada para dentro de menos de *4 horas*.\n\n` +
          `Por política del centro, las anulaciones con menos de 4 horas de antelación no pueden realizarse de forma automática. Por favor, comunícate directamente con recepción al 📞 *${clinic.telefono}*.`,
          targetPhoneId
        );
      }
    }
    if (!appt) {
      const upcoming = await getUpcomingAppointments(from, clinic.id_clinica);
      if (upcoming.length === 1) {
        appt = upcoming[0];
      } else if (upcoming.length > 1) {
        // Enviar lista interactiva para que el paciente seleccione exactamente cuál desea anular
        const rows = upcoming.slice(0, 10).map((a) => {
          const dt = a.start_time
            ? DateTime.fromISO(a.start_time, { zone: clinic.timezone || CLINIC_TIMEZONE })
            : null;
          const fechaStr = dt && dt.isValid
            ? dt.setLocale("es").toFormat("dd/MM HH:mm'h'")
            : a.appointment_date;
          return {
            id: `btn_cancelar_${a.id}`,
            title: `🗑️ ${fechaStr}`.slice(0, 24),
            description: `${a.patient_name || "Paciente"} - ${a.doctor_name || "Doctor"}`.slice(0, 72),
          };
        });

        return sendInteractiveList(
          from,
          `Hemos encontrado *${upcoming.length} citas activas* asociadas a tu número en *${clinic.nombre_clinica}*.\n\nPor favor, selecciona abajo cuál de ellas deseas *anular*:`,
          "📋 Seleccionar cita",
          [
            {
              title: "Tus citas activas",
              rows,
            },
          ],
          `Anular Cita`,
          `${clinic.nombre_clinica} · Cuidado Dental`,
          targetPhoneId
        );
      }
    }

    if (appt) {
      await deleteCalendarAppointment(
        appt.google_calendar_event_id,
        appt.start_time,
        from
      );
      if (appt.id) {
        await updateAppointmentRecord(appt.id, { status: "CANCELLED" });

        // ⚡ Motor Anti-Huecos de Citas Canceladas (Slot Recovery Engine)
        const cancelDate = appt.appointment_date || (appt.start_time ? appt.start_time.split("T")[0] : "");
        const cancelTime = appt.start_time && appt.start_time.includes("T")
          ? appt.start_time.split("T")[1].slice(0, 5)
          : "10:00";

        triggerSlotRecovery({
          cancelledAppointmentId: appt.id,
          date: cancelDate,
          time: cancelTime,
          workerId: mapDoctorToWorkerId(appt.doctor_name),
          clinicId: clinic.id_clinica || 1,
          clinicName: clinic.nombre_clinica,
          targetPhoneId,
        }).catch((err) => console.error("[Bot Engine] Error disparando Slot Recovery:", err));
      }
      clearSlotsCache(appt.appointment_date);

      // Limpiar contexto de la cita en sesión
      await updateSession({
        patientPhone: from,
        selectedAppointmentId: undefined,
        selectedCalendarEventId: undefined,
      });

      const startDt = appt.start_time
        ? DateTime.fromISO(appt.start_time, { zone: clinic.timezone || CLINIC_TIMEZONE })
        : null;
      const fechaLabel =
        startDt && startDt.isValid
          ? startDt.setLocale("es").toFormat("dd/MM/yyyy 'a las' HH:mm 'h'")
          : appt.appointment_date;

      return sendTextMessage(
        from,
        `🗑️ *Tu cita en ${clinic.nombre_clinica} ha sido cancelada con éxito.*\n\n` +
        `• 👤 *Paciente:* ${appt.patient_name || patientName || "Paciente"}\n` +
        `• 📅 *Cita cancelada:* ${fechaLabel}\n` +
        `• 👨‍⚕️ *Doctor:* ${appt.doctor_name || "Especialista"}\n` +
        `• 📍 *Ubicación:* ${clinic.nombre_clinica}\n\n` +
        `El espacio en el calendario ha quedado liberado. Si en el futuro deseas volver a agendar una cita, escribe *"Reservar"*. ¡Muchas gracias! 🦷`,
        targetPhoneId
      );
    } else {
      return sendTextMessage(
        from,
        `ℹ️ No encontramos ninguna cita activa para cancelar en ${clinic.nombre_clinica}. Si necesitas ayuda, por favor escríbenos directamente.`,
        targetPhoneId
      );
    }
  }

  // 3. Si el usuario pulsa en CONFIRMAR CITA (Actuar de inmediato, sin enviar Flows)
  const isConfirmDirect =
    normalizedButton.includes("confirmar") ||
    normalizedButton.includes("confirmo") ||
    normalizedText.includes("confirmar") ||
    normalizedText.includes("confirmo") ||
    normalizedText.includes("si, asistire") ||
    normalizedText.includes("sí, asistiré") ||
    normalizedText.includes("asistire") ||
    normalizedText.includes("asistiré");

  if (isConfirmDirect) {
    const apptId = buttonId?.replace("btn_confirmar_", "") || "";
    let appt: AppointmentRecord | null = null;
    if (apptId && apptId !== buttonId && /^\d+$/.test(apptId)) {
      appt = await getAppointmentById(apptId);
    }
    if (!appt && session?.selectedAppointmentId) {
      const sessionAppt = await getAppointmentById(session.selectedAppointmentId);
      if (sessionAppt && sessionAppt.status !== "CANCELLED") {
        appt = sessionAppt;
      }
    }
    if (!appt) {
      const upcoming = await getUpcomingAppointments(from, clinic.id_clinica);
      if (upcoming.length === 1) {
        appt = upcoming[0];
      } else if (upcoming.length > 1) {
        // Enviar lista interactiva para que el paciente seleccione cuál desea confirmar
        const rows = upcoming.slice(0, 10).map((a) => {
          const dt = a.start_time
            ? DateTime.fromISO(a.start_time, { zone: clinic.timezone || CLINIC_TIMEZONE })
            : null;
          const fechaStr = dt && dt.isValid
            ? dt.setLocale("es").toFormat("dd/MM HH:mm'h'")
            : a.appointment_date;
          return {
            id: `btn_confirmar_${a.id}`,
            title: `✅ ${fechaStr}`.slice(0, 24),
            description: `${a.patient_name || "Paciente"} - ${a.doctor_name || "Doctor"}`.slice(0, 72),
          };
        });

        return sendInteractiveList(
          from,
          `Hemos encontrado *${upcoming.length} citas activas* asociadas a tu número en *${clinic.nombre_clinica}*.\n\nPor favor, selecciona abajo cuál de ellas deseas *confirmar*:`,
          "📋 Seleccionar cita",
          [
            {
              title: "Tus citas activas",
              rows,
            },
          ],
          `Confirmar Asistencia`,
          `${clinic.nombre_clinica} · Cuidado Dental`,
          targetPhoneId
        );
      }
    }

    if (appt && appt.id) {
      await confirmAttendance(appt.id);
    }

    const startDt = appt?.start_time
      ? DateTime.fromISO(appt.start_time, { zone: clinic.timezone || CLINIC_TIMEZONE })
      : null;
    const fechaLabel =
      startDt && startDt.isValid
        ? startDt.setLocale("es").toFormat("dd/MM/yyyy 'a las' HH:mm 'h'")
        : appt?.appointment_date;

    return sendTextMessage(
      from,
      `✅ *¡Cita confirmada con éxito!*\n\n` +
      `Muchas gracias por confirmarnos tu asistencia, *${appt?.patient_name || patientName || "Paciente"}*. ` +
      `Tu cita para el *${fechaLabel || "día programado"}* en *${clinic.nombre_clinica}* queda 100% asegurada.\n\n` +
      `📍 *Ubicación:* ${clinic.nombre_clinica}\n` +
      `¡Te esperamos con todo listo! 🦷`,
      targetPhoneId
    );
  }

  // 4. Si el usuario selecciona un hueco de la lista interactiva (slot_YYYY-MM-DD_HH:MM)
  if (normalizedButton.startsWith("slot_") || normalizedButton.startsWith("doc_")) {
    let targetDate = DateTime.now().setZone(clinic.timezone || CLINIC_TIMEZONE).plus({ days: 1 }).toISODate()!;
    let hour = "10:00";
    let doctor = "Dr. Jose";

    if (normalizedButton.startsWith("slot_")) {
      const parts = buttonId!.split("_");
      targetDate = parts[1] || targetDate;
      hour = parts[2] || "10:00";
    } else if (normalizedButton.startsWith("doc_")) {
      const workerId = Number(buttonId!.replace("doc_", "")) || 1;
      doctor = await getWorkerNameById(workerId);
    }

    const startDt = DateTime.fromISO(`${targetDate}T${hour}:00`, { zone: clinic.timezone || CLINIC_TIMEZONE });
    const endDt = startDt.isValid ? startDt.plus({ minutes: 30 }) : null;
    const startIso = startDt.isValid ? startDt.toISO()! : "";
    const endIso = endDt && endDt.isValid ? endDt.toISO()! : "";

    let eventId: string | null = null;
    try {
      if (startIso && endIso) {
        eventId = await createCalendarAppointment({
          patientName: patientName || "Paciente",
          patientPhone: from,
          startIso,
          endIso,
          notes: `Reserva interactiva WhatsApp | Clínica: ${clinic.nombre_clinica} | Doctor: ${doctor}`,
        });
      }
    } catch (err) {
      console.error("[Bot Engine] Error creando evento en Calendar:", err);
    }

    try {
      if (startIso && endIso) {
        await saveConfirmedAppointment({
          patient_phone: from,
          patient_name: patientName || "Paciente",
          patient_surname: "",
          reason: "Consulta / Revisión",
          doctor_name: doctor,
          appointment_date: targetDate,
          start_time: startIso,
          end_time: endIso,
          google_calendar_event_id: eventId || undefined,
          status: "CONFIRMED",
        }, clinic.id_clinica);
        clearSlotsCache(targetDate);
      }
    } catch (err) {
      console.error("[Bot Engine] Error guardando cita interactiva:", err);
    }

    const fechaLabel = startDt.isValid
      ? startDt.setLocale("es").toFormat("dd/MM/yyyy")
      : targetDate;

    return sendTextMessage(
      from,
      `🎉 *¡Cita confirmada con éxito en ${clinic.nombre_clinica}!* \n\n` +
      `• 👤 *Paciente:* ${patientName || "Paciente"}\n` +
      `• 📅 *Fecha:* ${fechaLabel}\n` +
      `• ⏰ *Hora:* ${hour} h\n` +
      `• 👨‍⚕️ *Doctor:* ${doctor}\n` +
      `• 📍 *Ubicación:* ${clinic.nombre_clinica}\n\n` +
      `Si necesitas anular o modificar tu cita, escribe *"Gestionar"* en cualquier momento. ¡Te esperamos! 🦷`,
      targetPhoneId
    );
  }

  // 5. CLASIFICADOR INTELIGENTE DE LENGUAJE NATURAL
  // A) Intención de CANCELAR / ANULAR CITA
  const cancelRegex = /(cancel|anul|no puedo ir|no voy a poder|no podr[eé]|no puedo asistir|no podre asistir|no podré asistir|no voy a poder asistir|no me va bien|no me viene bien|imposible ir|imposible asistir|borrar cita|eliminar cita|quitar cita|dar de baja)/i;
  const isCancelIntent = cancelRegex.test(normalizedText) || normalizedButton === "btn_cancelar";

  // B) Intención de MODIFICAR / CAMBIAR / REAGENDAR CITA
  const modifyRegex = /(cambi|modif|reagend|reprogram|pospon|aplaz|mover (la )?cita|pasar (la )?cita|otr[oa] (d[ií]a|hora|fecha)|gestiona|mis? citas?)/i;
  const isModifyIntent =
    (!isCancelIntent && modifyRegex.test(normalizedText)) ||
    normalizedButton === "btn_gestionar" ||
    normalizedButton.includes("modificar") ||
    normalizedButton.includes("cambiar");

  // C) Si el paciente quiere cancelar, anular o modificar/cambiar su cita:
  if (isCancelIntent || isModifyIntent) {
    const allUpcoming = await getUpcomingAppointments(from, clinic.id_clinica, 0);
    const eligibleUpcoming = await getUpcomingAppointments(from, clinic.id_clinica, 4);

    if (allUpcoming.length > 0 && eligibleUpcoming.length === 0) {
      const nextAppt = allUpcoming[0];
      const dt = nextAppt.start_time
        ? DateTime.fromISO(nextAppt.start_time, { zone: clinic.timezone || CLINIC_TIMEZONE })
        : null;
      const rawDateStr = dt && dt.isValid
        ? dt.setLocale("es").toFormat("EEEE, d 'de' MMMM 'a las' HH:mm 'h'")
        : nextAppt.appointment_date;
      const fechaLabel = rawDateStr.charAt(0).toUpperCase() + rawDateStr.slice(1);
      const docLabel = nextAppt.doctor_name || "Especialista";

      return sendTextMessage(
        from,
        `⚠️ *Aviso de Gestión de Cita — ${clinic.nombre_clinica}*\n\n` +
        `Hemos localizado tu cita con *${docLabel}* para el *${fechaLabel}* (en menos de 4 horas).\n\n` +
        `Por política de la clínica, las anulaciones o modificaciones automáticas requieren un *mínimo de 4 horas de antelación*.\n\n` +
        `Al faltar menos de 4 horas para tu consulta, por favor contacta directamente con el centro llamando al 📞 *${clinic.telefono}* para que podamos atenderte y gestionar tu caso personalmente. 🦷`,
        targetPhoneId
      );
    }

    const upcoming = eligibleUpcoming;

    if (upcoming && upcoming.length > 0) {
      if (upcoming.length === 1) {
        const nextAppt = upcoming[0];
        const dt = nextAppt.start_time
          ? DateTime.fromISO(nextAppt.start_time, { zone: clinic.timezone || CLINIC_TIMEZONE })
          : null;
        const rawDateStr = dt && dt.isValid
          ? dt.setLocale("es").toFormat("EEEE, d 'de' MMMM 'a las' HH:mm 'h'")
          : nextAppt.appointment_date;
        const fechaLabel = rawDateStr.charAt(0).toUpperCase() + rawDateStr.slice(1);
        const docLabel = nextAppt.doctor_name || "Especialista";
        const reasonLabel = nextAppt.reason ? `\n🩺 *Tratamiento:* ${nextAppt.reason}` : "";

        if (isCancelIntent) {
          await sendTextMessage(
            from,
            `❌ *Anulación de Cita en ${clinic.nombre_clinica}*\n\n` +
            `Hemos localizado tu cita activa:\n` +
            `📅 *${fechaLabel}*\n` +
            `👨‍⚕️ *Especialista:* ${docLabel}` +
            `${reasonLabel}\n\n` +
            `Para confirmar la anulación y liberar tu hueco en el calendario, pulsa en el botón oficial de *"Gestionar Cita"* a continuación 👇`,
            targetPhoneId
          );
        } else {
          await sendTextMessage(
            from,
            `🔄 *Modificación de Cita en ${clinic.nombre_clinica}*\n\n` +
            `Hemos localizado tu cita activa:\n` +
            `📅 *${fechaLabel}*\n` +
            `👨‍⚕️ *Especialista:* ${docLabel}` +
            `${reasonLabel}\n\n` +
            `Para seleccionar un nuevo día u horario en tiempo real, pulsa en el botón oficial de *"Gestionar Cita"* a continuación 👇`,
            targetPhoneId
          );
        }
      } else {
        const summaryLines = upcoming.map((appt, i) => {
          const aDt = appt.start_time
            ? DateTime.fromISO(appt.start_time, { zone: clinic.timezone || CLINIC_TIMEZONE })
            : null;
          const aFecha = aDt && aDt.isValid
            ? aDt.setLocale("es").toFormat("EEEE, d 'de' MMMM 'a las' HH:mm 'h'")
            : appt.appointment_date;
          const capFecha = aFecha.charAt(0).toUpperCase() + aFecha.slice(1);
          const doc = appt.doctor_name || "Especialista";
          const treat = appt.reason ? ` · ${appt.reason}` : "";
          return `*${i + 1}.* 📅 ${capFecha}\n    👨‍⚕️ ${doc}${treat}`;
        }).join("\n\n");

        if (isCancelIntent) {
          await sendTextMessage(
            from,
            `❌ *Anulación de Citas en ${clinic.nombre_clinica}*\n\n` +
            `Hemos localizado *${upcoming.length} citas activas* a tu nombre:\n\n` +
            `${summaryLines}\n\n` +
            `Para seleccionar cuál de ellas deseas anular y liberar tu hueco en el calendario, pulsa en el botón oficial de *"Gestionar Cita"* a continuación 👇`,
            targetPhoneId
          );
        } else {
          await sendTextMessage(
            from,
            `🔄 *Modificación de Citas en ${clinic.nombre_clinica}*\n\n` +
            `Hemos localizado *${upcoming.length} citas activas* a tu nombre:\n\n` +
            `${summaryLines}\n\n` +
            `Para elegir cuál de ellas deseas modificar de día u horario en tiempo real, pulsa en el botón oficial de *"Gestionar Cita"* a continuación 👇`,
            targetPhoneId
          );
        }
      }

      // Enviar formulario interactivo WhatsApp Flow oficial "Gestionar Cita"
      const manageTplRes = await sendOfficialManageTemplate({
        to: from,
        phoneNumberId: targetPhoneId,
        flowToken: `manage_${clinic.id_clinica}_${from}`,
      });
      if (manageTplRes && !manageTplRes.error) {
        return manageTplRes;
      }

      const manageRes = await sendDirectManageFlow(from, clinic.id_clinica, targetPhoneId, clinic.nombre_clinica);
      if (manageRes && !manageRes.error) {
        return manageRes;
      }

      // Si el flow no estuviese disponible, fallback interactivo
      if (upcoming.length === 1) {
        const singleAppt = upcoming[0];
        const dtFallback = singleAppt.start_time
          ? DateTime.fromISO(singleAppt.start_time, { zone: clinic.timezone || CLINIC_TIMEZONE })
          : null;
        const flLabel = dtFallback && dtFallback.isValid
          ? dtFallback.setLocale("es").toFormat("dd/MM HH:mm'h'")
          : singleAppt.appointment_date;

        return sendInteractiveButtons(
          from,
          `¿Qué deseas hacer con tu cita del *${flLabel}*?`,
          [
            { id: `btn_cancelar_${singleAppt.id}`, title: "🗑️ Anular mi cita" },
            { id: "btn_reservar", title: "📅 Elegir otro día" },
            { id: "btn_info", title: "📞 Hablar con clínica" },
          ],
          undefined,
          "Gestión de Citas",
          targetPhoneId
        );
      } else {
        const rows = upcoming.slice(0, 10).map((a) => {
          const dt = a.start_time
            ? DateTime.fromISO(a.start_time, { zone: clinic.timezone || CLINIC_TIMEZONE })
            : null;
          const fechaStr = dt && dt.isValid
            ? dt.setLocale("es").toFormat("dd/MM HH:mm'h'")
            : a.appointment_date;
          return {
            id: `btn_cancelar_${a.id}`,
            title: `🗑️ ${fechaStr}`.slice(0, 24),
            description: `${a.patient_name || "Paciente"} - ${a.doctor_name || "Doctor"}`.slice(0, 72),
          };
        });

        return sendInteractiveList(
          from,
          `Hemos encontrado *${upcoming.length} citas activas* asociadas a tu número en *${clinic.nombre_clinica}*.\n\nPor favor, selecciona abajo cuál deseas gestionar:`,
          "📋 Seleccionar cita",
          [
            {
              title: "Tus citas activas",
              rows,
            },
          ],
          targetPhoneId
        );
      }
    } else {
      // Paciente sin citas activas
      return sendTextMessage(
        from,
        `ℹ️ No hemos encontrado ninguna cita activa pendiente de anulación o modificación asociada a tu número en *${clinic.nombre_clinica}*.\n\n` +
        `Si deseas agendar una nueva cita médica, pulsa en *"📋 Reservar cita"* o escribe *"Quiero una cita"*. ¡Te esperamos! 🦷`,
        targetPhoneId
      );
    }
  }

  // D) Intención de RESERVAR CITA
  const bookingRegex = /(reserv|agend|pedir cita|coger cita|nueva cita|quiero (una )?cita|solicitar cita)/i;
  const isBookingIntent =
    !isCancelIntent &&
    !isModifyIntent &&
    (bookingRegex.test(normalizedText) ||
      normalizedButton === "btn_reservar" ||
      normalizedButton.includes("reserv"));

  if (isBookingIntent) {
    // 1. Prioridad absoluta: Plantilla oficial aprobada en Meta (coger_cita_dentok2)
    const clinicSchedule = typeof clinic.horario_atencion === "string" && clinic.horario_atencion.trim()
      ? clinic.horario_atencion.trim()
      : "L-V 08:00-14:00 / 16:00-21:00";

    const officialTplRes = await sendOfficialBookingTemplate({
      to: from,
      phoneNumberId: targetPhoneId,
      flowToken: `book_${clinic.id_clinica}_${from}`,
      clinicName: clinic.nombre_clinica || "Clínica ClinicNova",
      clinicSchedule,
    });
    return officialTplRes;
  }

  // E) Intención de INFORMACIÓN / HORARIOS / UBICACIÓN
  const infoRegex = /(informaci[oó]n|horario|ubicaci[oó]n|donde est[aá]is|d[oó]nde est[aá]is|direcci[oó]n|contacto|tel[eé]fono)/i;
  const isInfoIntent =
    !isCancelIntent &&
    !isModifyIntent &&
    !isBookingIntent &&
    (infoRegex.test(normalizedText) ||
      normalizedButton === "btn_info" ||
      normalizedButton.includes("info"));

  if (isInfoIntent) {
    return sendTextMessage(
      from,
      `📍 *${clinic.nombre_clinica}*\n\n` +
      `• ⏰ *Horario de atención:* Lunes a Viernes de 09:00 a 14:30 y de 16:00 a 20:30 h\n` +
      `• 🦷 *Especialidades:* Odontología integral, Implantes, Ortodoncia y Estética Dental.\n` +
      `• 📍 *Ubicación:* ${clinic.nombre_clinica}\n\n` +
      `Para agendar una cita médica en tiempo real, puedes escribir *"Reservar"* o pulsar en *"📋 Reservar cita"*.`,
      targetPhoneId
    );
  }

  // 6. Saludo general: Enviar exclusivamente la plantilla oficial aprobada en Meta (coger_cita_dentok2)
  const clinicLabel = clinic.nombre_clinica || "Clínica ClinicNova";
  const clinicSchedule = typeof clinic.horario_atencion === "string" && clinic.horario_atencion.trim()
    ? clinic.horario_atencion.trim()
    : "L-V 08:00-14:00 / 16:00-21:00";

  return sendOfficialBookingTemplate({
    to: from,
    phoneNumberId: targetPhoneId,
    flowToken: `book_${clinic.id_clinica}_${from}`,
    clinicName: clinicLabel,
    clinicSchedule,
  });
}

/**
 * Envía el mensaje interactivo elegante de confirmación 48 horas antes de la cita
 * Incluye 3 botones interactivos y aviso de que si no responde su cita se mantendrá confirmada.
 */
export async function sendAppointmentConfirmation48h(appt: AppointmentRecord) {
  const clinic = await getClinicByPhoneOrId(appt.id_clinica);
  const clinicTz = clinic.timezone || CLINIC_TIMEZONE;

  const startDt = appt.start_time
    ? DateTime.fromISO(appt.start_time, { zone: clinicTz })
    : null;

  const fechaFormateada =
    startDt && startDt.isValid
      ? startDt.setLocale("es").toFormat("dd/MM/yyyy")
      : appt.appointment_date;
  const horaFormateada =
    startDt && startDt.isValid
      ? startDt.toFormat("HH:mm")
      : "10:00";

  const doctor = appt.doctor_name || "Especialista";
  const paciente = appt.patient_name || "Paciente";
  const apptKey = appt.id || "cita";

  // Guardar la cita en la sesión del paciente para resolución unívoca de respuestas y botones
  if (appt.id && appt.patient_phone) {
    await updateSession({
      patientPhone: appt.patient_phone,
      patientName: paciente,
      selectedAppointmentId: appt.id,
      selectedCalendarEventId: appt.google_calendar_event_id,
    });
  }

  const bodyText =
    `✨ *Confirmación de Cita — ${clinic.nombre_clinica}*\n\n` +
    `Estimado/a *${paciente}*,\n\n` +
    `Le recordamos que tiene una cita reservada con nosotros en 48 horas:\n\n` +
    `• 📅 *Fecha:* ${fechaFormateada}\n` +
    `• ⏰ *Hora:* ${horaFormateada} h\n` +
    `• 👨‍⚕️ *Doctor:* ${doctor}\n` +
    `• 📍 *Centro:* ${clinic.nombre_clinica}\n\n` +
    `Le agradeceríamos que confirme su asistencia seleccionando una opción abajo:\n\n` +
    `ℹ️ _Aviso: Si no responde, entenderemos que todo está correcto y su cita se dará como confirmada automáticamente._`;

  console.log(`[Bot Engine] ⏳ Enviando confirmación 48h con botones a ${appt.patient_phone} para cita ${fechaFormateada} ${horaFormateada} (${clinic.nombre_clinica})`);

  // Intentar primero mensaje interactivo con botones de acción directa
  const interactiveRes = await sendInteractiveButtons(
    appt.patient_phone,
    bodyText,
    [
      { id: `btn_confirmar_${apptKey}`, title: "✅ Confirmar" },
      { id: `btn_cancelar_${apptKey}`, title: "❌ No podré ir" },
    ],
    `Cita en ${clinic.nombre_clinica}`,
    `${clinic.nombre_clinica} · Cuidado Dental`,
    clinic.phone_number_id
  );

  if (interactiveRes && !interactiveRes.error) {
    console.log(`[Bot Engine] ✅ Confirmación 48h con botones interactivos entregada a ${appt.patient_phone}`);
    return interactiveRes;
  }

  // Fallback a plantilla oficial de confirmación 48h si la ventana de 24h estuviera cerrada
  console.warn("[Bot Engine] Fallback a plantilla oficial 48h tras error en botones:", interactiveRes?.error);
  try {
    const tplRes = await sendOfficialConfirmation48hTemplate({
      to: appt.patient_phone,
      patientName: paciente,
      clinicName: clinic.nombre_clinica,
      date: fechaFormateada,
      time: `${horaFormateada} h`,
      doctor,
      phoneNumberId: clinic.phone_number_id,
    });
    if (tplRes && !tplRes.error) {
      console.log(`[Bot Engine] ✅ Plantilla oficial 48h enviada como fallback a ${appt.patient_phone}`);
      return tplRes;
    }
  } catch (tplErr) {
    console.error("[Bot Engine] Error enviando plantilla de confirmación 48h:", tplErr);
  }

  return interactiveRes;
}

/**
 * Envía el recordatorio final 24 horas antes de la cita con lugar, fecha y hora
 */
export async function sendAppointmentReminder24h(appt: AppointmentRecord) {
  const clinic = await getClinicByPhoneOrId(appt.id_clinica);
  const clinicTz = clinic.timezone || CLINIC_TIMEZONE;

  const startDt = appt.start_time
    ? DateTime.fromISO(appt.start_time, { zone: clinicTz })
    : null;

  const fechaFormateada =
    startDt && startDt.isValid
      ? startDt.setLocale("es").toFormat("dd/MM/yyyy")
      : appt.appointment_date;
  const horaFormateada =
    startDt && startDt.isValid
      ? startDt.toFormat("HH:mm")
      : "10:00";

  const doctor = appt.doctor_name || "Especialista";
  const paciente = appt.patient_name || "Paciente";

  // Guardar la cita en la sesión del paciente
  if (appt.id && appt.patient_phone) {
    await updateSession({
      patientPhone: appt.patient_phone,
      patientName: paciente,
      selectedAppointmentId: appt.id,
      selectedCalendarEventId: appt.google_calendar_event_id,
    });
  }

  // Intentar primero plantilla oficial de recordatorio 24h si está aprobada en Meta
  try {
    const tplRes = await sendOfficialReminder24hTemplate({
      to: appt.patient_phone,
      patientName: paciente,
      clinicName: clinic.nombre_clinica,
      date: fechaFormateada,
      time: `${horaFormateada} h`,
      doctor,
      phoneNumberId: clinic.phone_number_id,
    });
    if (tplRes && !tplRes.error) {
      console.log(`[Bot Engine] ✅ Plantilla oficial 24h enviada a ${appt.patient_phone}`);
      return tplRes;
    }
  } catch (tplErr) {
    console.warn("[Bot Engine] Fallback a texto en recordatorio 24h:", tplErr);
  }

  const bodyText =
    `🔔 *Recordatorio de tu Cita de Mañana — ${clinic.nombre_clinica}*\n\n` +
    `Hola *${paciente}*, te recordamos los detalles de tu cita médica para mañana:\n\n` +
    `• 📅 *Fecha:* ${fechaFormateada}\n` +
    `• ⏰ *Hora:* ${horaFormateada} h\n` +
    `• 👨‍⚕️ *Doctor/a:* ${doctor}\n` +
    `• 📍 *Lugar:* ${clinic.nombre_clinica}\n\n` +
    `¡Te esperamos puntual para ofrecerte la mejor atención! Si necesitas alguna indicación para llegar, escríbenos. 🦷✨`;

  console.log(`[Bot Engine] ⏰ Enviando recordatorio final 24h a ${appt.patient_phone} para cita ${fechaFormateada} ${horaFormateada} (${clinic.nombre_clinica})`);

  return sendTextMessage(appt.patient_phone, bodyText, clinic.phone_number_id);
}

/**
 * Alias retrocompatible para el recordatorio
 */
export async function sendUpcomingAppointmentReminder(appt: AppointmentRecord) {
  return sendAppointmentReminder24h(appt);
}

/**
 * Envía la solicitud de valoración / reseña en Google Maps 2 horas después de la visita
 * Intenta primero la plantilla oficial aprobada en Meta (resena_google_post_visita)
 * y realiza fallback automático a mensaje interactivo directo con el link de Google Maps
 */
export async function sendPostVisitReviewRequest(appt: AppointmentRecord) {
  const clinic = await getClinicByPhoneOrId(appt.id_clinica);
  const paciente = appt.patient_name || "Paciente";
  const reviewUrl = clinic.maps || "https://maps.app.goo.gl/SSq6mbeb1fefePz76";

  // 1. Intentar primero con la plantilla oficial aprobada en Meta
  try {
    const tplRes = await sendOfficialReviewTemplate({
      to: appt.patient_phone,
      patientName: paciente,
      clinicName: clinic.nombre_clinica,
      phoneNumberId: clinic.phone_number_id,
    });
    if (tplRes && !tplRes.error) {
      console.log(`[Bot Engine] ⭐ Plantilla oficial de reseña Meta enviada con éxito a ${appt.patient_phone}`);
      return tplRes;
    }
  } catch (tplErr) {
    console.warn("[Bot Engine] Fallback a mensaje interactivo directo en reseña:", tplErr);
  }

  // 2. Fallback a mensaje con enlace directo
  const bodyText =
    `👋 ¡Hola *${paciente}*! Esperamos que tu consulta de hoy en *${clinic.nombre_clinica}* haya sido excelente y te sientas muy bien. 🦷✨\n\n` +
    `Tu opinión es fundamental para nosotros y ayuda a que nuevos pacientes confíen en nuestro equipo. ¿Nos regalarías 30 segundos con una reseña en Google? ⭐⭐⭐⭐⭐\n\n` +
    `👉 *Dejar mi reseña:* ${reviewUrl}\n\n` +
    `¡Muchísimas gracias por tu confianza y que tengas un excelente día!`;

  console.log(`[Bot Engine] ⭐ Enviando solicitud directa de reseña en Google a ${appt.patient_phone} (${clinic.nombre_clinica})`);

  return sendTextMessage(appt.patient_phone, bodyText, clinic.phone_number_id);
}

/**
 * Envía el mensaje de reactivación trimestral (recall a los 3 meses) con botón directo de Flow
 */
export async function send3MonthRecall(appt: AppointmentRecord) {
  const clinic = await getClinicByPhoneOrId(appt.id_clinica);
  const paciente = appt.patient_name || "Paciente";
  const clientFlow = await getClientFlow(clinic.id_clinica || 1, "appointment_booking");
  const targetFlowId = clientFlow?.meta_flow_id || BOOKING_FLOW_ID;

  const headerText = `🦷 ${clinic.nombre_clinica}`;
  const bodyText =
    `¡Hola *${paciente}*! 👋\n\n` +
    `Han pasado ya 3 meses desde tu última visita a *${clinic.nombre_clinica}*. Para garantizar tu salud bucodental y asegurar que todo evolucione de forma óptima, nuestro equipo recomienda una revisión trimestral de seguimiento y control. 🦷✨\n\n` +
    `Pulsa el botón de abajo para ver los huecos disponibles y agendar tu cita directamente por WhatsApp:`;

  console.log(`[Bot Engine] 🔄 Enviando recordatorio recall trimestral (3 meses) a ${appt.patient_phone} (${clinic.nombre_clinica})`);

  try {
    const res = await sendInteractiveFlowMessage({
      to: appt.patient_phone,
      flowId: targetFlowId,
      flowCta: "Reservar revisión",
      screen: "AGENDAR_CITA",
      flowToken: `recall3m_${clinic.id_clinica}_${appt.patient_phone}`,
      headerText,
      bodyText,
      footerText: `Revisión trimestral de control`,
      phoneNumberId: clinic.phone_number_id,
    });
    if (res && !res.error) return res;
  } catch (err) {
    console.warn("[Bot Engine] Fallback a texto en recall 3m:", err);
  }

  // Fallback a texto
  return sendTextMessage(
    appt.patient_phone,
    `${bodyText}\n\nEscribe *CITA* o *RESERVAR* para agendar en este momento.`,
    clinic.phone_number_id
  );
}

// Alias retrocompatible
export const send6MonthRecall = send3MonthRecall;

/**
 * Envía el mensaje interactivo directo de WhatsApp Flow para Agendar Cita (ID dinámico por clínica)
 */
export async function sendDirectBookingFlow(
  to: string,
  clinicId: number = 1,
  phoneNumberId?: string,
  clinicName: string = "Clinicnova"
) {
  const clientFlow = await getClientFlow(clinicId, "appointment_booking");
  const targetFlowId = clientFlow?.meta_flow_id || BOOKING_FLOW_ID;

  console.log(`[Bot Engine] 🚀 Enviando WhatsApp Flow directo (Agendar Cita ID: ${targetFlowId}) a ${to} (Clínica #${clinicId}, PhoneId: ${phoneNumberId})`);

  return sendInteractiveFlowMessage({
    to,
    flowId: targetFlowId,
    flowCta: "Reservar cita",
    screen: "AGENDAR_CITA",
    flowToken: `book_${clinicId}_${to}`,
    headerText: `🦷 ${clinicName}`,
    bodyText: `¡Hola! 👋 Bienvenido/a a *${clinicName}* 🦷\n\n¿Quieres agendar una cita?\nPulsa el botón de abajo 👇\n\n_Para consultar o anular una cita existente, escribe *Gestionar cita*_ 📅`,
    footerText: `Horario: L-V 08:00-14:00 / 16:00-21:00`,
    phoneNumberId,
  });
}

/**
 * Envía la lista interactiva de reserva (Horarios de Google Calendar + Especialistas)
 */
export async function sendInteractiveBookingList(
  to: string,
  clinic: any,
  phoneNumberId?: string,
  patientName: string = "Paciente"
) {
  const tz = clinic.timezone || CLINIC_TIMEZONE;
  const targetDate = DateTime.now().setZone(tz).plus({ days: 1 }).toISODate()!;

  let slots: any[] = [];
  try {
    slots = await getAvailableSlots(targetDate);
  } catch (err) {
    console.warn("[Bot Engine] Error obteniendo slots:", err);
  }

  let workers = await getWorkersForClinic(clinic.id_clinica);
  if (!workers || workers.length === 0) {
    workers = [
      { id: "1", title: "👨‍⚕️ Dr. Jose" },
      { id: "2", title: "👨‍⚕️ Dr. Manuel" },
    ];
  }

  const slotRows = (slots.length > 0 ? slots.slice(0, 6) : [
    { timeLabel: "09:00" },
    { timeLabel: "10:30" },
    { timeLabel: "12:00" },
    { timeLabel: "16:00" },
    { timeLabel: "17:30" },
    { timeLabel: "19:00" },
  ]).map((s) => ({
    id: `slot_${targetDate}_${s.timeLabel}`,
    title: `🕒 ${s.timeLabel} h`,
    description: `Cita para mañana ${DateTime.fromISO(targetDate).setLocale("es").toFormat("dd LLL")}`,
  }));

  const workerRows = workers.slice(0, 3).map((w) => ({
    id: `doc_${w.id}`,
    title: w.title.slice(0, 24),
    description: `Especialista en ${clinic.nombre_clinica}`,
  }));

  const bodyText =
    `📅 *Reserva de Cita en ${clinic.nombre_clinica}*\n\n` +
    `Hola *${patientName}*, pulsa el botón de abajo para ver los horarios disponibles de mañana o elegir tu especialista:`;

  return sendInteractiveList(
    to,
    bodyText,
    "📋 Ver horarios",
    [
      {
        title: "🕒 Horarios disponibles",
        rows: slotRows,
      },
      {
        title: "👨‍⚕️ Especialistas",
        rows: workerRows,
      },
    ],
    `Reserva ${clinic.nombre_clinica}`,
    `${clinic.nombre_clinica} · Cuidado Dental`,
    phoneNumberId
  );
}

/**
 * Envía el mensaje interactivo directo de WhatsApp Flow para Gestionar/Modificar Cita (ID dinámico por clínica)
 */
export async function sendDirectManageFlow(
  to: string,
  clinicId: number = 1,
  phoneNumberId?: string,
  clinicName: string = "Clinicnova"
) {
  const clientFlow = await getClientFlow(clinicId, "appointment_modify");
  const targetFlowId = clientFlow?.meta_flow_id || MODIFY_FLOW_ID;

  console.log(`[Bot Engine] 🚀 Enviando WhatsApp Flow directo (Gestionar Cita ID: ${targetFlowId}) a ${to} (Clínica #${clinicId}, PhoneId: ${phoneNumberId})`);

  return sendInteractiveFlowMessage({
    to,
    flowId: targetFlowId,
    flowCta: "Ver mis citas",
    screen: "BUSCAR_CITA",
    flowToken: `manage_${clinicId}_${to}`,
    headerText: `🔄 Gestionar tu Cita`,
    bodyText: `Pulsa en el botón de abajo para consultar, cambiar o anular tus citas activas en *${clinicName}*.`,
    footerText: `${clinicName} · Cuidado Dental`,
    phoneNumberId,
  });
}


/**
 * Procesa los datos devueltos por el formulario de WhatsApp Flow
 */
export async function handleFlowSubmission(
  from: string,
  flowData: FlowBookingData & FlowModifyData & Record<string, any>,
  phoneNumberId?: string
) {
  console.log(`[Bot Engine] 📥 Procesando formulario Flow de ${from}:`, flowData);

  const clinic = await getClinicByPhoneOrId(phoneNumberId || flowData.id_clinica || flowData.phone_number_id);
  const tz = clinic.timezone || CLINIC_TIMEZONE;

  const rawAction = String(
    flowData.accion ||
    flowData.action ||
    flowData.screen ||
    flowData.tipo_gestion ||
    ""
  ).toLowerCase().trim();

  // Detectar acciones de anulación o modificación
  const isCancel =
    rawAction === "cancelar" ||
    rawAction === "anular" ||
    rawAction === "cancelar_cita" ||
    rawAction === "anular_cita" ||
    rawAction.includes("cancel") ||
    rawAction.includes("anul") ||
    flowData.cancelar === true ||
    flowData.anular === true ||
    flowData.screen === "CANCELAR_CITA";

  const isModify =
    rawAction === "modificar" ||
    rawAction === "cambiar" ||
    rawAction === "reagendar" ||
    rawAction === "modificar_cita" ||
    rawAction.includes("modif") ||
    rawAction.includes("camb") ||
    flowData.modificar === true ||
    flowData.screen === "MODIFICAR_CITA" ||
    !!flowData.nuevo_horario ||
    !!flowData.nueva_fecha;

  const selectedId =
    flowData.cita_id ||
    flowData.cita_seleccionada ||
    flowData.citas_disponibles ||
    flowData.citas_activas ||
    flowData.citas ||
    flowData.mis_citas ||
    flowData.lista_citas;

  // A) CASO: PROCESO "modificar_cita_dentok" (CANCELAR O MODIFICAR)
  if (isCancel || isModify || (selectedId && selectedId !== "sin_citas")) {
    let appt: AppointmentRecord | null = null;
    if (selectedId && selectedId !== "sin_citas") {
      appt = await getAppointmentById(selectedId);
    }
    if (!appt) {
      const upcoming = await getUpcomingAppointments(from, clinic.id_clinica, 4);
      if (upcoming.length > 0) {
        appt = upcoming[0];
      }
    }

    if (appt) {
      const apptDt = appt.start_time
        ? DateTime.fromISO(appt.start_time, { zone: tz })
        : null;
      const nowClinic = DateTime.now().setZone(tz);
      if (apptDt && apptDt.isValid && apptDt <= nowClinic.plus({ hours: 4 })) {
        return sendTextMessage(
          from,
          `⚠️ *Aviso de Gestión de Cita — ${clinic.nombre_clinica}*\n\n` +
          `Por política del centro, no es posible cancelar ni modificar citas con menos de *4 horas de antelación* de forma automática.\n\n` +
          `Por favor, contacta directamente con el centro llamando al 📞 *${clinic.telefono}* para que podamos atenderte personalmente.`,
          phoneNumberId || clinic.phone_number_id
        );
      }
    }

    // A.1: CANCELAR CITA
    if (isCancel) {
      if (appt) {
        await deleteCalendarAppointment(
          appt.google_calendar_event_id,
          appt.start_time,
          from
        );
        console.log(`[Bot Engine] 🗑️ Evento Google Calendar borrado: ${appt.google_calendar_event_id || appt.start_time}`);

        if (appt.id) {
          await updateAppointmentRecord(appt.id, { status: "CANCELLED" });

          // ⚡ Motor Anti-Huecos de Citas Canceladas (Slot Recovery Engine)
          const cancelDate = appt.appointment_date || (appt.start_time ? appt.start_time.split("T")[0] : "");
          const cancelTime = appt.start_time && appt.start_time.includes("T")
            ? appt.start_time.split("T")[1].slice(0, 5)
            : "10:00";

          triggerSlotRecovery({
            cancelledAppointmentId: appt.id,
            date: cancelDate,
            time: cancelTime,
            workerId: mapDoctorToWorkerId(appt.doctor_name),
            clinicId: clinic.id_clinica || 1,
            clinicName: clinic.nombre_clinica,
            targetPhoneId: phoneNumberId || clinic.phone_number_id,
          }).catch((err) => console.error("[Bot Engine] Error disparando Slot Recovery:", err));
        }
        clearSlotsCache(appt.appointment_date);

        const startDt = appt.start_time
          ? DateTime.fromISO(appt.start_time, { zone: tz })
          : null;
        const fechaLabel =
          startDt && startDt.isValid
            ? startDt.setLocale("es").toFormat("dd/MM/yyyy 'a las' HH:mm 'h'")
            : appt.appointment_date;

        return sendTextMessage(
          from,
          `🗑️ *Tu cita en ${clinic.nombre_clinica} ha sido anulada con éxito.*\n\n` +
          `• 👤 *Paciente:* ${appt.patient_name || "Paciente"}\n` +
          `• 📅 *Cita cancelada:* ${fechaLabel}\n` +
          `• 👨‍⚕️ *Doctor:* ${appt.doctor_name || "Especialista"}\n` +
          `• 📍 *Ubicación:* ${clinic.nombre_clinica}\n\n` +
          `El hueco ha quedado liberado en nuestro calendario. Si en el futuro deseas volver a agendar una cita, escribe *"Hola"* o pulsa en *"Reservar cita"*. ¡Muchas gracias! 🦷`,
          clinic.phone_number_id
        );
      } else {
        return sendTextMessage(
          from,
          `ℹ️ No encontramos ninguna cita activa pendiente de anulación para tu número en ${clinic.nombre_clinica}. Si necesitas ayuda, por favor escríbenos directamente.`,
          clinic.phone_number_id
        );
      }
    }

    // A.2: MODIFICAR / REPROGRAMAR CITA
    if (isModify) {
      const nuevoHorario =
        flowData.nuevo_horario ||
        flowData.horarios_disponibles ||
        flowData.horario ||
        flowData.slot ||
        "10:00";
      const cleanHour = nuevoHorario.split("-")[0]?.replace("h", "").trim() || "10:00";

      const nuevaFechaRaw =
        flowData.nueva_fecha ||
        flowData.fecha ||
        flowData.date ||
        (appt ? appt.appointment_date : "") ||
        DateTime.now().setZone(tz).plus({ days: 1 }).toISODate()!;
      const targetDate = parseFlowDate(nuevaFechaRaw, tz);

      const startDt = DateTime.fromISO(`${targetDate}T${cleanHour}:00`, {
        zone: tz,
      });
      const endDt = startDt.isValid ? startDt.plus({ minutes: 30 }) : null;
      const startIso = startDt.isValid ? startDt.toISO()! : "";
      const endIso = endDt && endDt.isValid ? endDt.toISO()! : "";

      if (appt) {
        if (appt.google_calendar_event_id && startIso && endIso) {
          await updateCalendarAppointment(
            appt.google_calendar_event_id,
            startIso,
            endIso
          );
          console.log(`[Bot Engine] 🔄 Evento Google Calendar actualizado: ${appt.google_calendar_event_id}`);
        } else if (startIso && endIso) {
          const newEventId = await createCalendarAppointment({
            patientName: appt.patient_name,
            patientPhone: from,
            startIso,
            endIso,
            notes: `Modificada vía WhatsApp Flow | Doctor: ${appt.doctor_name || "Especialista"}`,
          });
          appt.google_calendar_event_id = newEventId || undefined;
        }

        if (appt.id && startIso && endIso) {
          await updateAppointmentRecord(appt.id, {
            appointment_date: targetDate,
            start_time: startIso,
            end_time: endIso,
            google_calendar_event_id: appt.google_calendar_event_id,
            status: "CONFIRMED",
          });
        }
        clearSlotsCache();

        const fechaFormateada = startDt.isValid
          ? startDt.setLocale("es").toFormat("dd/MM/yyyy")
          : targetDate;

        const calLinks = getCalendarIntegrationLinks({
          id: appt.id,
          title: `Cita Dental en ${clinic.nombre_clinica} - ${appt.doctor_name || "Especialista"}`,
          description: `Cita médica reprogramada para: ${appt.patient_name || "Paciente"}.\nEspecialista: ${appt.doctor_name || "Especialista"}.\nClínica: ${clinic.nombre_clinica}`,
          location: clinic.nombre_clinica,
          startIso,
          endIso,
        });

        return sendTextMessage(
          from,
          `🔄 *¡Tu cita en ${clinic.nombre_clinica} ha sido modificada con éxito!*\n\n` +
          `• 👤 *Paciente:* ${appt.patient_name || "Paciente"}\n` +
          `• 📅 *Nueva Fecha:* ${fechaFormateada}\n` +
          `• ⏰ *Nueva Hora:* ${cleanHour} h\n` +
          `• 📍 *Ubicación:* ${clinic.nombre_clinica}\n\n` +
          `${calLinks.whatsAppSnippet}\n\n` +
          `Tu nuevo horario ya está registrado en nuestro sistema. ¡Te esperamos! 🦷`,
          clinic.phone_number_id
        );
      }
    }
  }

  // B) CASO: PROCESO "Agendar cita Dentok" (Reserva de cita)
  const nombre = flowData.nombre || flowData.name || flowData.first_name || "Paciente";
  const apellidos = flowData.apellidos || flowData.surname || flowData.last_name || "";
  const nombreCompleto = `${nombre} ${apellidos}`.trim();

  // Tratamiento interactivo y motivo personalizado
  const tratamientoId = String(flowData.tratamiento || flowData.motivo || "").trim().toLowerCase();
  const motivoOtro = String(flowData.motivo_otro || flowData.otro || "").trim();

  let motivo = "Revisión / Consulta";
  let duracionMinutos = 60;

  switch (tratamientoId) {
    case "revision":
      motivo = "🔍 Revisión / Valoración inicial";
      duracionMinutos = 30;
      break;
    case "limpieza":
      motivo = "✨ Limpieza dental / Higiene";
      duracionMinutos = 30;
      break;
    case "extraccion":
      motivo = "🦷 Extracción muela del juicio / Cirugía";
      duracionMinutos = 60;
      break;
    case "empaste":
      motivo = "🛠️ Empaste / Reconstrucción dental";
      duracionMinutos = 60;
      break;
    case "endodoncia":
      motivo = "⚡ Endodoncia / Tratamiento de conducto";
      duracionMinutos = 60;
      break;
    case "implante":
      motivo = "🔩 Implante dental / Prótesis";
      duracionMinutos = 60;
      break;
    case "otro":
      motivo = motivoOtro ? `✏️ Tratamiento: ${motivoOtro}` : "Tratamiento personalizado";
      duracionMinutos = 60;
      break;
    default:
      if (motivoOtro) {
        motivo = motivoOtro;
      } else if (flowData.motivo) {
        motivo = flowData.motivo;
      }
      duracionMinutos = (motivo.toLowerCase().includes("revision") || motivo.toLowerCase().includes("limpieza")) ? 30 : 60;
  }

  // Mapeo dinámico de doctor
  let rawDoctor = flowData.doctor || flowData.trabajador || flowData.trabajadores_disponibles || flowData.doctores_disponibles || "1";
  const workerId = mapDoctorToWorkerId(rawDoctor);
  const doctorName = await getWorkerNameById(workerId);
  const workerCalendarId = await getCalendarForWorker(workerId);

  const horarioRaw =
    flowData.horarios_disponibles ||
    flowData.horario ||
    flowData.slot ||
    flowData.time ||
    flowData.hora ||
    "10:00";

  const fechaRaw =
    flowData.fecha ||
    flowData.date ||
    flowData.min_date ||
    DateTime.now().setZone(tz).plus({ days: 1 }).toISODate() ||
    "";
  const targetDate = parseFlowDate(fechaRaw, tz);

  // Extraer la hora limpia (ejemplo: "10:00 - 11:00" -> "10:00")
  const horaInicio = horarioRaw.split("-")[0]?.replace("h", "").trim() || "10:00";
  const startDt = DateTime.fromISO(`${targetDate}T${horaInicio}:00`, {
    zone: tz,
  });
  const endDt = startDt.isValid
    ? startDt.plus({ minutes: duracionMinutos })
    : DateTime.now().setZone(tz).plus({ days: 1, hours: 10, minutes: duracionMinutos });

  const startIso = startDt.isValid
    ? startDt.toISO()!
    : DateTime.now().setZone(tz).plus({ days: 1, hours: 10 }).toISO()!;
  const endIso = endDt.isValid
    ? endDt.toISO()!
    : DateTime.now().setZone(tz).plus({ days: 1, hours: 10, minutes: duracionMinutos }).toISO()!;

  console.log(`[Bot Engine] 📅 Agendando cita (${duracionMinutos} min) para ${nombreCompleto}: ${startIso} -> ${endIso} (${clinic.nombre_clinica} - ${doctorName} - ${motivo})`);

  // 1. Crear evento en Google Calendar
  let eventId: string | null = null;
  try {
    eventId = await createCalendarAppointment({
      patientName: nombreCompleto,
      patientPhone: from,
      startIso,
      endIso,
      notes: `Motivo: ${motivo} | Doctor: ${doctorName} | Clínica: ${clinic.nombre_clinica}`,
      calendarId: workerCalendarId || undefined,
    });
    console.log("[Bot Engine] 📅 Evento creado en Google Calendar con ID:", eventId);
  } catch (calErr) {
    console.error("[Bot Engine] ❌ Error en Google Calendar:", calErr);
  }

  // 2. Guardar cita en Supabase (citas_generadas_v2 y clientes)
  let savedCitaId: string | null = null;
  try {
    savedCitaId = await saveConfirmedAppointment({
      patient_phone: from,
      patient_name: nombre,
      patient_surname: apellidos,
      reason: motivo,
      doctor_name: doctorName,
      appointment_date: targetDate,
      start_time: startIso,
      end_time: endIso,
      google_calendar_event_id: eventId || undefined,
      status: "CONFIRMED",
      raw_flow_data: flowData,
    }, clinic.id_clinica);
    console.log(`[Bot Engine] 💾 Cita registrada en Supabase para clínica '${clinic.nombre_clinica}' (ID #${clinic.id_clinica}, Cita #${savedCitaId})`);
    clearSlotsCache(targetDate);
  } catch (supaErr) {
    console.error("[Bot Engine] ❌ Error guardando en Supabase:", supaErr);
  }

  const fechaFormateada = startDt.isValid
    ? startDt.setLocale("es").toFormat("dd/MM/yyyy")
    : targetDate;
  const horaFormateada = startDt.isValid
    ? startDt.toFormat("HH:mm")
    : horaInicio;

  // 3. Generar enlaces de calendario para Apple y Android
  const calLinks = getCalendarIntegrationLinks({
    id: savedCitaId || undefined,
    title: `Cita Dental en ${clinic.nombre_clinica} - ${doctorName}`,
    description: `Cita para ${nombreCompleto}.\nEspecialista: ${doctorName}.\nMotivo: ${motivo}.\nClínica: ${clinic.nombre_clinica}`,
    location: clinic.nombre_clinica,
    startIso,
    endIso,
  });

  // 4. Confirmar al paciente por WhatsApp con enlaces de calendario
  const duracionText = duracionMinutos === 30 ? "30 minutos" : "1 hora";
  const mensajeConfirmacion =
    `🎉 *¡Cita confirmada con éxito en ${clinic.nombre_clinica}!* \n\n` +
    `• 👤 *Paciente:* ${nombreCompleto}\n` +
    `• 🦷 *Tratamiento:* ${motivo}\n` +
    `• ⏱️ *Duración:* ${duracionText}\n` +
    `• 👨‍⚕️ *Doctor:* ${doctorName}\n` +
    `• 📅 *Fecha:* ${fechaFormateada}\n` +
    `• ⏰ *Hora:* ${horaFormateada} h\n\n` +
    `📍 *Ubicación:* ${clinic.nombre_clinica}\n\n` +
    `${calLinks.whatsAppSnippet}\n\n` +
    `Si necesitas anular o modificar tu cita, puedes hacerlo en cualquier momento pulsando en *"Gestionar cita"*. ¡Te esperamos! 🦷`;

  return sendTextMessage(from, mensajeConfirmacion, clinic.phone_number_id);
}
