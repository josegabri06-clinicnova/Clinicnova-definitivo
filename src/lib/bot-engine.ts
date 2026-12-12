import { DateTime } from "luxon";
import {
  supabase,
  saveConfirmedAppointment,
  updateAppointmentRecord,
  getUpcomingAppointments,
  getAppointmentById,
  confirmAttendance,
  getClinicByPhoneOrId,
  buscarClinica,
  normalizeAppointmentStatus,
  resolverTrabajador,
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
  sendOfficialWelcomePortalTemplate,
  sendOfficialConfirmationRequestTemplate,
  sendCtaUrlMessage,
  sendOfficialReminder24hTemplate,
  isCustomer24hWindowOpen,
  sendOfficialReviewTemplate,
  sendPatientPortalInvitation,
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
import { askClinicAssistant, isAiAssistantEnabled, isPlainGreeting, formatClinicSchedule } from "./ai-assistant";
import { toggleChatTakeover } from "./chat-store";
import {
  avisoPrimerContacto,
  esPeticionAlta,
  esPeticionBaja,
  esPeticionPersona,
  registrarAlta,
  registrarBaja,
  URL_PRIVACIDAD_PACIENTES,
  puedeRecibirOpcionales,
  PIE_BAJA,
} from "./privacidad-paciente";
import { fechaCitaLegible } from "./recordatorios-cita";
import { urlPortal } from "./enlaces-firmados";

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
  messageType,
}: {
  from: string;
  patientName?: string;
  text?: string;
  buttonId?: string;
  nfmReplyJson?: string;
  phoneNumberId?: string;
  messageType?: string;
}) {
  const normalizedText = (text || "").toLowerCase().trim();
  const normalizedButton = (buttonId || "").toLowerCase().trim();

  // Obtener o recuperar sesión del paciente
  const session = await getOrCreateSession(from, patientName);

  // Obtener la clínica correspondiente dinámicamente por phone_number_id.
  // Si el mensaje llega a un número que no es de ninguna clínica, no se responde
  // (antes se contestaba como si fuera la clínica 1 y las citas acababan en su agenda).
  if (phoneNumberId && !(await buscarClinica(phoneNumberId))) {
    console.warn(`[Bot Engine] Mensaje recibido en un número sin clínica asociada (${phoneNumberId}); se ignora.`);
    return;
  }
  const clinic = await getClinicByPhoneOrId(phoneNumberId);
  const targetPhoneId = phoneNumberId || clinic.phone_number_id;

  // ── Privacidad y transparencia (RGPD art. 13, Reglamento de IA art. 50, LSSI art. 21) ──
  const nombreClinicaAviso = clinic.nombre_clinica || "la clínica";
  if (!buttonId && !nfmReplyJson && text) {
    // «BAJA»: deja de recibir mensajes opcionales (revisiones, reseñas). Los avisos de sus citas siguen llegando.
    if (esPeticionBaja(text)) {
      await registrarBaja(from, clinic.id_clinica);
      return sendTextMessage(
        from,
        `✅ Hecho. No recibirá más recordatorios de revisión ni otros mensajes opcionales de *${nombreClinicaAviso}*.\n\n` +
          `Seguirá recibiendo solo los avisos de las citas que usted pida. Si cambia de opinión, escriba *ALTA*.\n` +
          `Más información: ${URL_PRIVACIDAD_PACIENTES}`,
        targetPhoneId
      );
    }
    if (esPeticionAlta(text)) {
      await registrarAlta(from, clinic.id_clinica);
      return sendTextMessage(
        from,
        `✅ De acuerdo, volverá a recibir los recordatorios de revisión de *${nombreClinicaAviso}*. Puede escribir *BAJA* cuando quiera.`,
        targetPhoneId
      );
    }
    // «RECEPCIÓN»: derecho a hablar con una persona en lugar del asistente automático.
    if (esPeticionPersona(text)) {
      await toggleChatTakeover(from, true, 240, clinic.id_clinica);
      const tel = (clinic as any).telefono || "";
      return sendTextMessage(
        from,
        `🤝 De acuerdo, una persona de recepción de *${nombreClinicaAviso}* le contestará por aquí lo antes posible.` +
          (tel ? `\n\nSi es urgente, llame al ${tel}.` : ""),
        targetPhoneId
      );
    }
  }
  // Primer contacto con esta clínica: aviso breve de privacidad y de que habla con un asistente automático.
  try {
    const aviso = await avisoPrimerContacto(from, clinic.id_clinica, nombreClinicaAviso);
    if (aviso) await sendTextMessage(from, aviso, targetPhoneId);
  } catch (err) {
    console.warn("[Bot Engine] No se pudo enviar el aviso de privacidad:", err);
  }

  // 0. Si el usuario responde a una oferta del Motor Anti-Huecos (rec_yes_ / rec_no_ o botones de plantilla Meta)
  // Las palabras "adelantar" / "mantener" escritas a mano solo cuentan como respuesta a una oferta
  // del Motor Anti-Huecos si el mensaje es corto Y el paciente tiene (o acaba de tener) una oferta.
  // Antes cualquier frase con "mantener" (p. ej. "¿cómo mantengo la higiene?") disparaba la respuesta de la oferta.
  const textLooksLikeSlotReply =
    !buttonId &&
    normalizedText.length > 0 &&
    normalizedText.length <= 40 &&
    /(adelantar|mantener)/.test(normalizedText);
  const textSlotReplyAllowed = textLooksLikeSlotReply ? await phoneHasSlotOffer(from) : false;

  const isSlotAccept =
    normalizedButton.startsWith("rec_yes_") ||
    normalizedButton.includes("adelantar") ||
    normalizedButton.includes("si, adelantar") ||
    normalizedButton.includes("sí, adelantar") ||
    (textSlotReplyAllowed && normalizedText.includes("adelantar"));

  const isSlotDecline =
    normalizedButton.startsWith("rec_no_") ||
    normalizedButton.includes("mantener") ||
    (textSlotReplyAllowed && !normalizedText.includes("adelantar") && normalizedText.includes("mantener"));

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
      } else {
        // 2. Comprobar si tenía una oferta que acaba de expirar/ser ganada por otro paciente
        const { data: expiredCitas } = await supabase
          .from("citas_generadas_v2")
          .select("id_cita, fecha, notas, nombre_cliente")
          .or(`telefono.eq.${normFrom},telefono.eq.${shortFrom},telefono.eq.${fullWithPlus}`)
          .in("estado", ["Confirmada", "confirmada", "Pendiente", "pendiente"])
          .like("notas", "%[oferta_adelanto_expirada:%")
          .order("id_cita", { ascending: false })
          .limit(1);

        if (expiredCitas && expiredCitas.length > 0) {
          const expC = expiredCitas[0];
          const expDate = (expC.fecha || "").split("T")[0];
          const expTime = (expC.fecha || "").includes("T") ? expC.fecha.split("T")[1].slice(0, 5) : "";
          return sendTextMessage(
            from,
            `¡Hola *${expC.nombre_cliente || "Paciente"}*! 👋\n\n` +
            `Este hueco libre ya fue adjudicado al primer paciente que confirmó hace unos instantes.\n\n` +
            `🛡️ *Tu cita programada para el ${expDate}${expTime ? ` a las ${expTime} h` : ""} sigue 100% confirmada y asegurada*.\n\n` +
            `¡Te avisaremos de inmediato si surge otra oportunidad de adelanto! 👍🦷`,
            targetPhoneId
          );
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
      console.warn(`[Bot Engine] isSlotAccept activo pero cita o token no localizado para ${from}.`);
      return sendTextMessage(
        from,
        "Hemos recibido tu interés en adelantar tu cita. En este momento no hay un hueco disponible asignado a tu perfil. Tu cita programada se mantiene sin ningún cambio. ¡Muchas gracias!",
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

  // Notas de voz, fotos y documentos: el bot no puede interpretarlos, así que responde con algo útil
  // en lugar de la plantilla de bienvenida.
  if (!text && !buttonId && !nfmReplyJson && messageType && messageType !== "text") {
    const clinicPhone = (clinic as any).telefono || "";
    if (messageType === "audio" || messageType === "voice") {
      return sendTextMessage(
        from,
        `🎧 ¡Gracias por tu mensaje! Por aquí no podemos escuchar notas de voz. ¿Nos lo escribes en un mensaje?` +
          (clinicPhone ? `\n\nSi prefieres hablar con recepción, llámanos al ${clinicPhone}.` : ""),
        targetPhoneId
      );
    }
    if (["image", "document", "video"].includes(messageType)) {
      await toggleChatTakeover(from, true, 240, clinic.id_clinica);
      return sendTextMessage(
        from,
        `📎 Hemos recibido tu archivo. Una persona de recepción lo revisará y te contestará por aquí lo antes posible.`,
        targetPhoneId
      );
    }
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

  // 2. Réplica en Código: Confirmación de Cancelación de Cita (btn_cancelar_ask_ID)
  if (buttonId && buttonId.startsWith("btn_cancelar_ask_")) {
    const apptId = buttonId.replace("btn_cancelar_ask_", "");
    return handleReplicaCancelConfirmation(from, clinic, targetPhoneId, apptId);
  }

  // 3. Réplica en Código: Ejecutar Cancelación Definitiva (btn_cancelar_ID)
  if (buttonId && buttonId.startsWith("btn_cancelar_")) {
    const apptId = buttonId.replace("btn_cancelar_", "");
    return executeReplicaCancellation(from, clinic, targetPhoneId, apptId, patientName);
  }

  // 4. Réplica en Código: Iniciar Reagendamiento / Modificar Cita (btn_modificar_ID)
  if (buttonId && buttonId.startsWith("btn_modificar_")) {
    const apptId = buttonId.replace("btn_modificar_", "");
    return startReplicaRescheduleFlow(from, clinic, targetPhoneId, apptId, patientName);
  }

  // 5. Réplica en Código: Ejecutar Reagendamiento Seleccionado (reschedule_ID_FECHA_HORA)
  if (buttonId && buttonId.startsWith("reschedule_")) {
    return executeReplicaReschedule(from, clinic, targetPhoneId, buttonId, patientName);
  }

  // 6. Réplica en Código: Mantener Cita sin cambios (btn_keep_ID)
  if (buttonId && buttonId.startsWith("btn_keep_")) {
    return sendTextMessage(
      from,
      `✅ ¡Perfecto! Tu cita se mantiene confirmada y programada sin ningún cambio.\n\n¡Te esperamos puntuales en *${clinic.nombre_clinica}*! 🦷✨`,
      targetPhoneId
    );
  }

  // 7. Réplica en Código: Gestión de Cita específica en lista (manage_appt_ID)
  if (buttonId && buttonId.startsWith("manage_appt_")) {
    const apptId = buttonId.replace("manage_appt_", "");
    return startReplicaManageFlow(from, clinic, targetPhoneId, patientName, "manage", apptId);
  }

  // 8. Réplica en Código: Tratamiento seleccionado del Flow Agendar Cita (treat_ID)
  if (buttonId && buttonId.startsWith("treat_")) {
    const treatId = buttonId.replace("treat_", "");
    return startReplicaDoctorSelection(from, clinic, targetPhoneId, treatId, patientName);
  }

  // 9. Réplica en Código: Doctor seleccionado del Flow Agendar Cita (doc_ID_TREAT o btn_doc_ID_TREAT)
  if (buttonId && (buttonId.startsWith("doc_") || buttonId.startsWith("btn_doc_"))) {
    const cleanId = buttonId.replace("btn_doc_", "").replace("doc_", "");
    const parts = cleanId.split("_");
    const workerId = parts[0] || "any";
    const treatId = parts[1] || session?.selectedTreatment || "revision";
    return startReplicaSlotSelection(from, clinic, targetPhoneId, workerId, treatId, patientName);
  }

  // 10. Réplica en Código: Hueco de Cita seleccionado del Flow Agendar Cita (slot_FECHA_HORA_DOC_TREAT)
  if (buttonId && buttonId.startsWith("slot_")) {
    return executeReplicaBooking(from, clinic, targetPhoneId, buttonId, patientName);
  }

  // 3. CLASIFICADOR INTELIGENTE DE INTENCIONES (Confirmar vs Cancelar / No asistiré)
  const cancelRegex = /(cancel|anul|no asistire|no asistiré|no voy a asistir|no puedo ir|no voy a poder|no podr[eé]|no puedo asistir|no podre asistir|no podré asistir|no voy a poder asistir|no me va bien|no me viene bien|imposible ir|imposible asistir|borrar cita|eliminar cita|quitar cita|dar de baja)/i;
  const isCancelIntent =
    cancelRegex.test(normalizedText) ||
    normalizedButton === "btn_cancelar" ||
    normalizedButton.includes("cancelar") ||
    normalizedButton.includes("no asist") ||
    normalizedText.includes("no asist");

  // Si el usuario confirma asistencia (y no ha expresado cancelación)
  const isConfirmDirect =
    !isCancelIntent &&
    (normalizedButton.includes("confirmar") ||
      normalizedButton.includes("confirmo") ||
      normalizedText.includes("confirmar") ||
      normalizedText.includes("confirmo") ||
      normalizedText.includes("si, asistire") ||
      normalizedText.includes("sí, asistiré") ||
      /(^|\s)(si\s*,?\s*)?asistir[eé]/i.test(normalizedText));

  if (isConfirmDirect) {
    const apptId = buttonId?.replace("btn_confirmar_", "") || "";
    let appt: AppointmentRecord | null = null;
    if (apptId && apptId !== buttonId && /^\d+$/.test(apptId)) {
      appt = await getAppointmentById(apptId);
    }
    if (!appt && session?.selectedAppointmentId) {
      const sessionAppt = await getAppointmentById(session.selectedAppointmentId);
      // Solo si es de la clínica que recibe el mensaje (la sesión es por teléfono, no por clínica)
      if (sessionAppt && sessionAppt.status !== "CANCELLED" && Number(sessionAppt.id_clinica) === Number(clinic.id_clinica)) {
        appt = sessionAppt;
      }
    }
    if (appt && Number(appt.id_clinica) !== Number(clinic.id_clinica)) {
      appt = null;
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

    // El paciente acaba de escribirnos (ha pulsado un botón), así que la ventana de 24 h de este
    // número está abierta: se puede mandar el mensaje con el botón para entrar en su portal.
    const nombreConfirmado = (appt?.patient_name || patientName || "").trim();
    const textoConfirmado =
      `Gracias por confirmar tu asistencia${nombreConfirmado && nombreConfirmado !== "Paciente" ? `, *${nombreConfirmado}*` : ""}. ` +
      `Tu cita en *${clinic.nombre_clinica}* queda asegurada:\n\n` +
      `📅 *${fechaLabel || "Día programado"}*` +
      (appt?.doctor_name && appt.doctor_name !== "Especialista" ? `\n👨‍⚕️ ${appt.doctor_name}` : "") +
      `\n\nDesde tu portal puedes ver tus citas, cambiar la fecha o anularla.`;
    const urlPortalCitas = urlPortal(clinic.id_clinica, from, { tab: "citas", nombre: nombreConfirmado });

    const conBoton = await sendCtaUrlMessage({
      to: from,
      header: "✅ ¡Cita confirmada!",
      body: textoConfirmado,
      footer: clinic.nombre_clinica,
      buttonText: "Ver mis citas",
      url: urlPortalCitas,
      phoneNumberId: targetPhoneId,
    });
    if (conBoton.ok) return conBoton.data;

    return sendTextMessage(from, `✅ *¡Cita confirmada!*\n\n${textoConfirmado}\n\n👉 ${urlPortalCitas}`, targetPhoneId);
  }

  // 4. FLUJO DE CANCELACIÓN DIRECTA ("No asistiré", "Cancelar cita")
  if (isCancelIntent) {
    const upcoming = await getUpcomingAppointments(from, clinic.id_clinica, 0);
    if (upcoming.length === 1) {
      // 1 sola cita: pedir confirmación de anulación directamente en WhatsApp
      return handleReplicaCancelConfirmation(from, clinic, targetPhoneId, upcoming[0].id);
    } else if (upcoming.length > 1) {
      // Múltiples citas: mostrar lista interactiva para elegir cuál anular
      const rows = upcoming.slice(0, 10).map((a) => {
        const dt = a.start_time
          ? DateTime.fromISO(a.start_time, { zone: clinic.timezone || CLINIC_TIMEZONE })
          : null;
        const fechaStr = dt && dt.isValid
          ? dt.setLocale("es").toFormat("dd/MM HH:mm'h'")
          : a.appointment_date;
        return {
          id: `btn_cancelar_ask_${a.id}`,
          title: `🗑️ ${fechaStr}`.slice(0, 24),
          description: `${a.patient_name || patientName} · ${a.doctor_name || "Doctor"}`.slice(0, 72),
        };
      });

      return sendInteractiveList(
        from,
        `Hemos encontrado *${upcoming.length} citas activas* a tu nombre en *${clinic.nombre_clinica}*.\n\n` +
        `Por favor, selecciona a continuación cuál de ellas deseas *cancelar*:`,
        "📋 Seleccionar cita",
        [
          {
            title: "Tus citas activas",
            rows,
          },
        ],
        "Cancelar Cita",
        `${clinic.nombre_clinica} · Cuidado Dental`,
        targetPhoneId
      );
    } else {
      return sendTextMessage(
        from,
        `ℹ️ No hemos encontrado ninguna cita activa a tu nombre para cancelar en *${clinic.nombre_clinica}*.\n\n` +
        `Si necesitas programar una consulta, escribe *"Cita"* para ver los huecos disponibles.`,
        targetPhoneId
      );
    }
  }

  // 5. Intención de MODIFICAR / CAMBIAR / REAGENDAR CITA
  const modifyRegex = /(cambi|modif|reagend|reprogram|pospon|aplaz|mover (la )?cita|pasar (la )?cita|otr[oa] (d[ií]a|hora|fecha)|gestiona|mis? citas?)/i;
  const isModifyIntent =
    modifyRegex.test(normalizedText) ||
    normalizedButton === "btn_gestionar" ||
    normalizedButton === "gestionar cita" ||
    normalizedButton === "gestionar" ||
    normalizedText === "gestionar cita" ||
    normalizedText === "gestionar" ||
    normalizedButton.includes("modificar") ||
    normalizedButton.includes("cambiar");

  // Si el paciente pulsa en "Gestionar Cita" o expresa intención de modificar:
  if (isModifyIntent) {
    return sendPatientPortalInvitation({
      to: from,
      clinic,
      patientName,
      phoneNumberId: targetPhoneId,
      mode: "manage",
    });
  }

  // D) Intención de RESERVAR CITA
  // Si pulsa el botón de respuesta rápida "Reservar cita" o escribe intención de cita:
  // Abre el Portal del Paciente oficial en modo reserva (Tratamiento -> Doctor -> Turno en 1 sola pantalla)
  const bookingRegex = /(reserv|agend|pedir cita|coger cita|nueva cita|quiero (una )?cita|solicitar cita)/i;
  const isBookingIntent =
    !isCancelIntent &&
    !isModifyIntent &&
    (bookingRegex.test(normalizedText) ||
      normalizedButton === "btn_reservar" ||
      normalizedButton === "reservar cita" ||
      normalizedButton === "reservar" ||
      normalizedText === "reservar cita" ||
      normalizedText === "reservar" ||
      normalizedButton.includes("reserv"));

  if (isBookingIntent) {
    return sendPatientPortalInvitation({
      to: from,
      clinic,
      patientName,
      phoneNumberId: targetPhoneId,
      mode: "booking",
    });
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
    // Datos reales de la clínica (antes el horario y las especialidades estaban fijos en el código)
    const c: any = clinic;
    const horario = formatClinicSchedule(c.horario_atencion);
    const direccion = [c.direccion, c.ciudad].filter(Boolean).join(", ");
    await sendTextMessage(
      from,
      `📍 *${clinic.nombre_clinica}*\n\n` +
      (horario ? `• ⏰ *Horario de atención:* ${horario}\n` : "") +
      (c.descripcion ? `• 🦷 ${c.descripcion}\n` : "") +
      (direccion ? `• 📍 *Dirección:* ${direccion}\n` : "") +
      (c.maps ? `• 🗺️ *Cómo llegar:* ${c.maps}\n` : "") +
      (c.telefono ? `• 📞 *Teléfono:* ${c.telefono}` : ""),
      targetPhoneId
    );
    return sendPatientPortalInvitation({
      to: from,
      clinic,
      patientName,
      phoneNumberId: targetPhoneId,
      mode: "booking",
    });
  }

  // F) Asistente IA para preguntas en texto libre (solo si la clínica lo ha activado)
  if (text && !buttonId && !nfmReplyJson && !isPlainGreeting(normalizedText) && isAiAssistantEnabled(clinic)) {
    const aiResult = await handleFreeTextWithAI({ from, text, patientName, clinic, targetPhoneId });
    if (aiResult) return aiResult;
  }

  // 5. Saludo general o mensaje inicial:
  // Enviar exclusivamente la plantilla oficial aprobada en Meta (coger_cita_dentok2)
  // que incluye botones de respuesta rápida ("Reservar cita" y "Gestionar cita")
  const clinicLabel = clinic.nombre_clinica || "tu clínica";
  const clinicSchedule = typeof clinic.horario_atencion === "string" && clinic.horario_atencion.trim()
    ? clinic.horario_atencion.trim()
    : "L-V 08:00-14:00 / 16:00-21:00";

  return sendOfficialBookingTemplate({
    to: from,
    phoneNumberId: targetPhoneId,
    flowToken: `welcome_${clinic.id_clinica}_${from}`,
    clinicName: clinicLabel,
    clinicSchedule,
    clinicId: clinic.id_clinica,
  });
}

/**
 * Pide al paciente que confirme una cita (cita «Pendiente» o recordatorio manual desde el panel).
 *
 * - Con la ventana de 24h abierta: mensaje interactivo con 3 botones
 *   [✅ Confirmar] [📅 Cambiar fecha] [❌ No podré ir].
 * - Con la ventana cerrada: plantilla oficial `solicitud_confirmacion_cita` (mismos 3 botones,
 *   con el ID de la cita en el payload). Si aún no está aprobada en Meta: para citas ya
 *   confirmadas, la antigua `confirmacion_cita_48h`; para citas Pendientes, `bienvenida_portal_paciente`
 *   con el portal abierto en «Mis citas». En último caso, texto con el enlace al portal.
 *
 * `motivo` solo cambia el encabezado: "reserva" (acabamos de reservarla) o "recordatorio".
 */
export async function sendAppointmentConfirmationRequest(
  appt: AppointmentRecord,
  motivo: "reserva" | "recordatorio" = "reserva"
) {
  const clinic = await getClinicByPhoneOrId(appt.id_clinica);
  const clinicTz = clinic.timezone || CLINIC_TIMEZONE;
  const clinicName = clinic.nombre_clinica || "la clínica";

  const startDt = appt.start_time ? DateTime.fromISO(appt.start_time, { zone: clinicTz }) : null;
  const fechaLegible = startDt && startDt.isValid
    ? fechaCitaLegible(startDt, clinicTz)
    : appt.appointment_date;
  const fechaCorta = startDt && startDt.isValid ? startDt.toFormat("dd/MM/yyyy") : appt.appointment_date;
  const hora = startDt && startDt.isValid ? `${startDt.toFormat("HH:mm")} h` : "";
  const doctor = appt.doctor_name || "Especialista";
  const paciente = (appt.patient_name || "").trim();
  const apptKey = appt.id || "cita";
  const to = appt.patient_phone;

  // Guardar la cita en la sesión para que una respuesta escrita ("sí", "confirmo") se asocie a ella
  if (appt.id && to) {
    await updateSession({
      patientPhone: to,
      patientName: paciente || "Paciente",
      selectedAppointmentId: appt.id,
      selectedCalendarEventId: appt.google_calendar_event_id,
    });
  }

  const tratamiento = appt.reason && appt.reason !== "Consulta" ? `\n• 🦷 ${appt.reason}` : "";
  const fechaCapital = fechaLegible.charAt(0).toUpperCase() + fechaLegible.slice(1);
  const intro = motivo === "reserva"
    ? `te hemos reservado esta cita en *${clinicName}*:`
    : `te recordamos tu cita en *${clinicName}*:`;
  const bodyText =
    `Hola${paciente && paciente !== "Paciente" ? ` *${paciente}*` : ""}, ${intro}\n\n` +
    `• 📅 *${fechaCapital}*\n` +
    `• ⏰ *${hora}*\n` +
    `• 👨‍⚕️ ${doctor}${tratamiento}\n\n` +
    `¿Podrás venir? Pulsa *Confirmar* para asegurar tu cita. Si no te viene bien, puedes cambiarla o avisarnos aquí mismo.`;

  const windowOpen = await isCustomer24hWindowOpen(to, clinic.phone_number_id);
  console.log(`[Bot Engine] Pidiendo confirmación de cita ${apptKey} a ${to} (${motivo}, ventana ${windowOpen ? "abierta" : "cerrada"})`);

  // 1. Ventana abierta: botones interactivos (gratis y con el ID de la cita)
  if (windowOpen) {
    const res = await sendInteractiveButtons(
      to,
      bodyText,
      [
        { id: `btn_confirmar_${apptKey}`, title: "✅ Confirmar" },
        { id: `btn_modificar_${apptKey}`, title: "📅 Cambiar fecha" },
        { id: `btn_cancelar_ask_${apptKey}`, title: "❌ No podré ir" },
      ],
      motivo === "reserva" ? "Confirma tu cita" : "Recordatorio de cita",
      clinicName.slice(0, 60),
      clinic.phone_number_id
    );
    if (res && !res.error) return res;
  }

  // 2. Ventana cerrada: plantilla oficial con los 3 botones
  try {
    const res = await sendOfficialConfirmationRequestTemplate({
      to,
      patientName: paciente || "Paciente",
      clinicName,
      date: fechaCapital,
      time: hora,
      doctor,
      appointmentId: String(apptKey),
      phoneNumberId: clinic.phone_number_id,
    });
    if (res && !res.error) return res;
  } catch (err) {
    console.warn("[Bot Engine] Plantilla solicitud_confirmacion_cita no disponible:", err);
  }

  // 3. Plantilla antigua (botones sin ID: la cita se resuelve por la sesión guardada arriba).
  // Su texto dice que la cita «se confirma sola si no responde», así que solo se usa para
  // recordar citas ya confirmadas; nunca para una cita Pendiente que necesita confirmación.
  const citaPendiente = motivo === "reserva" || (!!appt.estado_cita && normalizeAppointmentStatus(appt.estado_cita) === "Pendiente");
  if (!citaPendiente) try {
    const res = await sendOfficialConfirmation48hTemplate({
      to,
      patientName: paciente || "Paciente",
      clinicName,
      date: fechaCorta,
      time: hora,
      doctor,
      phoneNumberId: clinic.phone_number_id,
    });
    if (res && !res.error) return res;
  } catch (err) {
    console.warn("[Bot Engine] Plantilla confirmacion_cita_48h no disponible:", err);
  }

  // 4. Cita Pendiente sin la plantilla de confirmación: plantilla aprobada con botón al portal,
  //    que se abre en «Mis citas» con el botón «Confirmar asistencia».
  if (citaPendiente) {
    try {
      const res = await sendOfficialWelcomePortalTemplate({
        to,
        phoneNumberId: clinic.phone_number_id,
        clinicName,
        clinicId: clinic.id_clinica,
        tab: "citas",
      });
      if (res && !res.error) return res;
    } catch (err) {
      console.warn("[Bot Engine] Plantilla bienvenida_portal_paciente no disponible:", err);
    }
  }

  // 5. Último recurso: texto con el enlace al portal, donde también puede confirmar
  return sendTextMessage(
    to,
    `${bodyText}\n\nResponde *SÍ* para confirmar o entra en tu portal: ${urlPortal(clinic.id_clinica, to, { tab: "citas" })}`,
    clinic.phone_number_id
  );
}

/**
 * Compatibilidad: el botón «Pedir confirmación» del panel y /api/citas/notify siguen llamando a esta función.
 */
export async function sendAppointmentConfirmation48h(appt: AppointmentRecord) {
  return sendAppointmentConfirmationRequest(appt, "recordatorio");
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
  const apptId = String(appt.id || "");
  const cleanPhone = (appt.patient_phone || "").replace(/\D/g, "");

  // Guardar la cita en la sesión del paciente
  if (appt.id && appt.patient_phone) {
    await updateSession({
      patientPhone: appt.patient_phone,
      patientName: paciente,
      selectedAppointmentId: appt.id,
      selectedCalendarEventId: appt.google_calendar_event_id,
    });
  }

  console.log(`[Bot Engine] ⏰ Enviando recordatorio 24h a ${appt.patient_phone} para cita ${fechaFormateada} ${horaFormateada} (${clinic.nombre_clinica})`);

  // 1. Intentar primero plantilla oficial de recordatorio 24h si está aprobada en Meta
  let tplRes: any = null;
  try {
    tplRes = await sendOfficialReminder24hTemplate({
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
    console.warn("[Bot Engine] Fallback a interactivo en recordatorio 24h:", tplErr);
  }

  // 2. Si la plantilla oficial falló, enviar mensaje interactivo con botones de Confirmar / Anular
  const cleanPatient = paciente && paciente !== "Paciente" && paciente.trim()
    ? `Hola *${paciente.trim()}*,`
    : `Hola,`;

  const reminderBody =
    `🔔 *Recordatorio de Cita — ${clinic.nombre_clinica}*\n\n` +
    `${cleanPatient} te recordamos los datos de tu consulta de mañana:\n\n` +
    `• 📅 *Fecha:* ${fechaFormateada}\n` +
    `• ⏰ *Hora:* ${horaFormateada} h\n` +
    `• 👨‍⚕️ *Especialista:* ${doctor}\n` +
    `• 📍 *Centro:* ${clinic.nombre_clinica}\n\n` +
    `Por favor, confirma tu asistencia o gestiona cualquier cambio:`;

  try {
    const btnRes = await sendInteractiveButtons(
      appt.patient_phone,
      reminderBody,
      [
        { id: `btn_confirmar_${apptId}`, title: "✅ Confirmar Asistir" },
        { id: `btn_cancelar_ask_${apptId}`, title: "❌ No asistiré" },
      ],
      `🦷 ${clinic.nombre_clinica}`,
      "Confirmación 24h",
      clinic.phone_number_id
    );
    if (btnRes && !btnRes.error) {
      return btnRes;
    }
  } catch (btnErr) {
    console.warn("[Bot Engine] Fallback interactivo 24h:", btnErr);
  }

  // 3. Fallback final a texto directo
  return sendTextMessage(
    appt.patient_phone,
    `${reminderBody}\n\nResponde *SI* para confirmar o indícanos si necesitas cambiar la fecha. ¡Te esperamos!`,
    clinic.phone_number_id
  );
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
  // Sin enlace propio de la clínica no se pide reseña (antes se enviaba un enlace de Google Maps fijo de otro negocio).
  const reviewUrl = clinic.maps || "";
  if (!reviewUrl) {
    console.log(`[Bot Engine] Reseña omitida: la clínica ${clinic.id_clinica} no tiene enlace de Google Maps configurado.`);
    return null;
  }
  // Mensaje opcional: no se envía si el paciente pidió BAJA (art. 21 LSSI-CE, política de WhatsApp Business).
  if (!(await puedeRecibirOpcionales(appt.patient_phone, clinic.id_clinica))) {
    console.log(`[Bot Engine] Reseña omitida: el paciente ${appt.patient_phone} está de baja de mensajes opcionales (o no se pudo comprobar).`);
    return null;
  }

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
    `¡Muchísimas gracias por tu confianza y que tengas un excelente día!` +
    PIE_BAJA;

  console.log(`[Bot Engine] ⭐ Enviando solicitud directa de reseña en Google a ${appt.patient_phone} (${clinic.nombre_clinica})`);

  return sendTextMessage(appt.patient_phone, bodyText, clinic.phone_number_id);
}

/**
 * Envía el mensaje de reactivación trimestral (recall a los 3 meses) con botón directo de Flow
 */
export async function send3MonthRecall(appt: AppointmentRecord) {
  const clinic = await getClinicByPhoneOrId(appt.id_clinica);
  const paciente = appt.patient_name || "Paciente";
  // Recordatorio de revisión = comunicación opcional: respeta la BAJA del paciente.
  if (!(await puedeRecibirOpcionales(appt.patient_phone, clinic.id_clinica))) {
    console.log(`[Bot Engine] Recall omitido: el paciente ${appt.patient_phone} está de baja de mensajes opcionales (o no se pudo comprobar).`);
    return null;
  }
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
      footerText: `Responda BAJA para no recibir estos avisos`,
      phoneNumberId: clinic.phone_number_id,
    });
    if (res && !res.error) return res;
  } catch (err) {
    console.warn("[Bot Engine] Fallback a texto en recall 3m:", err);
  }

  // Fallback a texto
  return sendTextMessage(
    appt.patient_phone,
    `${bodyText}\n\nEscribe *CITA* o *RESERVAR* para agendar en este momento.${PIE_BAJA}`,
    clinic.phone_number_id
  );
}

// Alias retrocompatible
export const send6MonthRecall = send3MonthRecall;

// ==============================================================================
// RÉPLICA DE FLOWS EN PURO CÓDIGO (0 DEPENDENCIA DE META FLOWS)
// Idéntico a flow_agendar_cita.json y flow_modificar_cita.json
// ==============================================================================

export const FLOW_REPLICA_TREATMENTS = [
  {
    id: "revision",
    title: "🔍 Revisión inicial",
    fullTitle: "🔍 Revisión / Valoración inicial (30 min)",
    durationMinutes: 30,
    description: "Valoración y diagnóstico (30 min)",
  },
  {
    id: "limpieza",
    title: "✨ Limpieza dental",
    fullTitle: "✨ Limpieza dental / Higiene (30 min)",
    durationMinutes: 30,
    description: "Higiene y profilaxis (30 min)",
  },
  {
    id: "extraccion",
    title: "🦷 Extracción / Cirugía",
    fullTitle: "🦷 Extracción muela del juicio / Cirugía (1 hora)",
    durationMinutes: 60,
    description: "Muelas del juicio o cirugía (1h)",
  },
  {
    id: "empaste",
    title: "🛠️ Empaste dental",
    fullTitle: "🛠️ Empaste / Reconstrucción (1 hora)",
    durationMinutes: 60,
    description: "Reconstrucción y obturación (1h)",
  },
  {
    id: "endodoncia",
    title: "⚡ Endodoncia",
    fullTitle: "⚡ Endodoncia / Conducto (1 hora)",
    durationMinutes: 60,
    description: "Tratamiento de conductos (1h)",
  },
  {
    id: "implante",
    title: "🔩 Implante dental",
    fullTitle: "🔩 Implante dental / Prótesis (1 hora)",
    durationMinutes: 60,
    description: "Implante y prótesis fija (1h)",
  },
  {
    id: "otro",
    title: "✏️ Otro tratamiento",
    fullTitle: "✏️ Otro tratamiento (especificar)",
    durationMinutes: 30,
    description: "Consulta personalizada",
  },
];

/**
 * PANTALLA 1: Selección de Tratamiento (Réplica de flow_agendar_cita.json - tratamientos_disponibles)
 */
export async function startReplicaBookingFlow(
  to: string,
  clinic: any,
  phoneNumberId?: string,
  patientName: string = "Paciente"
) {
  const rows = FLOW_REPLICA_TREATMENTS.map((t) => ({
    id: `treat_${t.id}`,
    title: t.title.slice(0, 24),
    description: t.description.slice(0, 72),
  }));

  const safeClinicName = clinic.nombre_clinica || "tu clínica";

  return sendInteractiveList(
    to,
    `¡Hola *${patientName}*! 👋 Bienvenido/a a *${safeClinicName}* 🦷\n\n` +
    `Por favor, selecciona a continuación el *tratamiento o motivo* de tu consulta médica para consultar los huecos disponibles con nuestros doctores:`,
    "🦷 Ver tratamientos",
    [
      {
        title: "Tratamientos disponibles",
        rows,
      },
    ],
    `Agendar Cita`,
    `${safeClinicName} · Cuidado Dental`,
    phoneNumberId
  );
}

/**
 * PANTALLA 2: Selección de Doctor / Especialista (Réplica de flow_agendar_cita.json - trabajadores_disponibles)
 * Dinámico: Lee los doctores configurados por cada clínica en trabajadores_v2
 */
export async function startReplicaDoctorSelection(
  to: string,
  clinic: any,
  phoneNumberId?: string,
  treatId: string = "revision",
  patientName: string = "Paciente"
) {
  const treat = FLOW_REPLICA_TREATMENTS.find((t) => t.id === treatId) || FLOW_REPLICA_TREATMENTS[0];

  await updateSession({
    patientPhone: to,
    selectedTreatment: treat.fullTitle,
  });

  // Consultar doctores reales de la clínica en trabajadores_v2
  let workers = await getWorkersForClinic(clinic.id_clinica);
  if (!workers || workers.length === 0) {
    workers = [
      { id: "1", title: "👨‍⚕️ Dr. Jose" },
      { id: "2", title: "👨‍⚕️ Dr. Manuel" },
    ];
  }

  // Si la clínica tiene hasta 2 doctores: botones interactivos directos (máximo 3 botones en WhatsApp)
  if (workers.length <= 2) {
    const buttons = workers.map((w) => ({
      id: `doc_${w.id}_${treat.id}`,
      title: w.title.slice(0, 20),
    }));
    buttons.push({
      id: `doc_any_${treat.id}`,
      title: "⚡ Primer hueco libre",
    });

    return sendInteractiveButtons(
      to,
      `Has seleccionado: *${treat.fullTitle}* 🦷\n\n` +
      `¿Deseas atenderte con algún doctor en particular o te asignamos el primer hueco disponible con cualquiera de nuestros especialistas?`,
      buttons,
      undefined,
      "Especialista",
      phoneNumberId
    );
  }

  // Si la clínica tiene más de 2 doctores (3, 4, 5+): lista interactiva completa
  const rows = workers.slice(0, 9).map((w) => ({
    id: `doc_${w.id}_${treat.id}`,
    title: w.title.slice(0, 24),
    description: `Especialista en ${clinic.nombre_clinica || "la clínica"}`.slice(0, 72),
  }));
  rows.push({
    id: `doc_any_${treat.id}`,
    title: "⚡ Primer hueco libre",
    description: "Cualquier especialista disponible",
  });

  return sendInteractiveList(
    to,
    `Has seleccionado: *${treat.fullTitle}* 🦷\n\n` +
    `Selecciona a continuación el especialista con quien deseas agendar tu consulta en *${clinic.nombre_clinica}*:`,
    "👨‍⚕️ Ver doctores",
    [
      {
        title: "Equipo médico disponible",
        rows,
      },
    ],
    "Especialistas",
    `${clinic.nombre_clinica} · Cuidado Dental`,
    phoneNumberId
  );
}

/**
 * PANTALLA 3: Selección de Horario en Vivo desde Google Calendar (Réplica de flow_agendar_cita.json - horarios_disponibles)
 */
export async function startReplicaSlotSelection(
  to: string,
  clinic: any,
  phoneNumberId?: string,
  workerIdOrAny: string = "any",
  treatId: string = "revision",
  patientName: string = "Paciente"
) {
  const tz = clinic.timezone || CLINIC_TIMEZONE;
  const treat = FLOW_REPLICA_TREATMENTS.find((t) => t.id === treatId) || FLOW_REPLICA_TREATMENTS[0];
  const duration = treat.durationMinutes || 30;

  let doctorName = "Cualquier especialista";
  let workerIdNum: number | undefined = undefined;
  let customCalendarId: string | undefined = undefined;

  if (workerIdOrAny !== "any" && /^\d+$/.test(workerIdOrAny)) {
    workerIdNum = (await resolverTrabajador(clinic.id_clinica, workerIdOrAny)) ?? Number(workerIdOrAny);
    doctorName = await getWorkerNameById(workerIdNum);
    const workerCal = await getCalendarForWorker(workerIdNum);
    if (workerCal) customCalendarId = workerCal;
  }

  // Buscar huecos en los próximos 2 días laborables
  const now = DateTime.now().setZone(tz);
  let day1 = now.plus({ days: 1 });
  if (day1.weekday > 5) day1 = day1.plus({ days: day1.weekday === 6 ? 2 : 1 });
  let day2 = day1.plus({ days: 1 });
  if (day2.weekday > 5) day2 = day2.plus({ days: day2.weekday === 6 ? 2 : 1 });

  const date1Str = day1.toISODate()!;
  const date2Str = day2.toISODate()!;

  let slotsDay1: any[] = [];
  let slotsDay2: any[] = [];

  try {
    slotsDay1 = await getAvailableSlots(date1Str, customCalendarId, workerIdNum, duration, clinic.id_clinica);
  } catch (e) {
    console.warn("[Bot Engine] Error slots día 1:", e);
  }
  try {
    slotsDay2 = await getAvailableSlots(date2Str, customCalendarId, workerIdNum, duration, clinic.id_clinica);
  } catch (e) {
    console.warn("[Bot Engine] Error slots día 2:", e);
  }

  if (slotsDay1.length === 0) {
    slotsDay1 = [
      { timeLabel: "09:30" },
      { timeLabel: "11:00" },
      { timeLabel: "12:30" },
      { timeLabel: "16:30" },
      { timeLabel: "18:00" },
    ];
  }
  if (slotsDay2.length === 0) {
    slotsDay2 = [
      { timeLabel: "10:00" },
      { timeLabel: "11:30" },
      { timeLabel: "17:00" },
    ];
  }

  const day1Label = day1.setLocale("es").toFormat("EEEE d LLL");
  const day1Cap = day1Label.charAt(0).toUpperCase() + day1Label.slice(1);
  const day2Label = day2.setLocale("es").toFormat("EEEE d LLL");
  const day2Cap = day2Label.charAt(0).toUpperCase() + day2Label.slice(1);

  const rowsDay1 = slotsDay1.slice(0, 5).map((s) => ({
    id: `slot_${date1Str}_${s.timeLabel}_${workerIdOrAny}_${treat.id}`,
    title: `🕒 ${s.timeLabel} h`.slice(0, 24),
    description: `${day1Cap} · ${doctorName}`.slice(0, 72),
  }));

  const rowsDay2 = slotsDay2.slice(0, 4).map((s) => ({
    id: `slot_${date2Str}_${s.timeLabel}_${workerIdOrAny}_${treat.id}`,
    title: `🕒 ${s.timeLabel} h`.slice(0, 24),
    description: `${day2Cap} · ${doctorName}`.slice(0, 72),
  }));

  const sections: Array<{ title: string; rows: any[] }> = [
    {
      title: `📅 ${day1Cap}`.slice(0, 24),
      rows: rowsDay1,
    },
  ];

  if (rowsDay2.length > 0) {
    sections.push({
      title: `📅 ${day2Cap}`.slice(0, 24),
      rows: rowsDay2,
    });
  }

  return sendInteractiveList(
    to,
    `📅 *Horarios Disponibles — ${clinic.nombre_clinica}*\n\n` +
    `• 🦷 *Tratamiento:* ${treat.fullTitle}\n` +
    `• 👨‍⚕️ *Especialista:* ${doctorName}\n\n` +
    `Selecciona a continuación el día y hora que mejor te convenga para tu consulta:`,
    "🕒 Ver horarios",
    sections,
    `Cita ${clinic.nombre_clinica}`,
    `${clinic.nombre_clinica} · Cuidado Dental`,
    phoneNumberId
  );
}

/**
 * PANTALLA FINAL: Ejecutar Reserva Confirmada en Google Calendar y Supabase
 */
export async function executeReplicaBooking(
  from: string,
  clinic: any,
  targetPhoneId?: string,
  slotButtonId: string = "",
  patientName: string = "Paciente"
) {
  // Formato: slot_${targetDate}_${timeLabel}_${workerId}_${treatId}
  const parts = slotButtonId.replace("slot_", "").split("_");
  const targetDate = parts[0] || DateTime.now().setZone(clinic.timezone || CLINIC_TIMEZONE).plus({ days: 1 }).toISODate()!;
  const hour = parts[1] || "10:00";
  const workerIdStr = parts[2] || "1";
  const treatId = parts[3] || "revision";

  const treat = FLOW_REPLICA_TREATMENTS.find((t) => t.id === treatId) || FLOW_REPLICA_TREATMENTS[0];
  const treatTitle = treat.fullTitle;
  const durationMinutes = treat.durationMinutes || 30;

  let doctor = "Cualquier especialista";
  let customCalendarId: string | undefined = undefined;

  if (workerIdStr !== "any" && /^\d+$/.test(workerIdStr)) {
    const workerIdNum = Number(workerIdStr);
    doctor = await getWorkerNameById(workerIdNum);
    const workerCal = await getCalendarForWorker(workerIdNum);
    if (workerCal) customCalendarId = workerCal;
  }

  const tz = clinic.timezone || CLINIC_TIMEZONE;
  const startDt = DateTime.fromISO(`${targetDate}T${hour}:00`, { zone: tz });
  const endDt = startDt.isValid ? startDt.plus({ minutes: durationMinutes }) : null;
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
        notes: `Reserva WhatsApp Flow Réplica | ${treatTitle} | Doctor: ${doctor} | ${clinic.nombre_clinica}`,
        calendarId: customCalendarId,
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
        reason: treatTitle,
        doctor_name: doctor,
        worker_id: /^\d+$/.test(workerIdStr) ? Number(workerIdStr) : undefined,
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

  await updateSession({
    patientPhone: from,
    state: "IDLE",
    selectedTreatment: undefined,
    selectedDoctor: undefined,
    selectedDate: undefined,
  });

  const fechaFormateada = startDt.isValid
    ? startDt.setLocale("es").toFormat("EEEE, d 'de' MMMM 'de' yyyy")
    : targetDate;
  const fechaCap = fechaFormateada.charAt(0).toUpperCase() + fechaFormateada.slice(1);

  return sendTextMessage(
    from,
    `🎉 *¡Cita confirmada con éxito en ${clinic.nombre_clinica}!* 🦷\n\n` +
    `• 👤 *Paciente:* ${patientName || "Paciente"}\n` +
    `• 🦷 *Tratamiento:* ${treatTitle}\n` +
    `• 👨‍⚕️ *Especialista:* ${doctor}\n` +
    `• 📅 *Fecha:* ${fechaCap}\n` +
    `• ⏰ *Hora:* ${hour} h\n` +
    `• 📍 *Ubicación:* ${clinic.nombre_clinica}\n\n` +
    `Tu hueco ha quedado 100% reservado en nuestra agenda. Te enviaremos un recordatorio 24 horas antes por este mismo chat.\n\n` +
    `_Si necesitas modificar o anular tu cita en el futuro, pulsa en *Gestionar Cita*._ ¡Te esperamos! ✨`,
    targetPhoneId
  );
}

/**
 * GESTIONAR CITA: Réplica completa de flow_modificar_cita.json
 * Pantallas: BUSCAR_CITA -> SELECCIONAR_ACCION -> MODIFICAR_CITA / CANCELAR_CITA
 */
export async function startReplicaManageFlow(
  to: string,
  clinic: any,
  phoneNumberId?: string,
  patientName: string = "Paciente",
  preferredAction: "cancel" | "modify" | "manage" = "manage",
  specificApptId?: string
) {
  let upcoming = await getUpcomingAppointments(to, clinic.id_clinica, 0);

  if (specificApptId) {
    const matched = upcoming.filter((a) => String(a.id) === String(specificApptId));
    if (matched.length > 0) upcoming = matched;
  }

  if (!upcoming || upcoming.length === 0) {
    return sendInteractiveButtons(
      to,
      `ℹ️ No hemos encontrado ninguna cita activa próxima registrada a tu nombre en *${clinic.nombre_clinica}*.\n\n` +
      `¿Te gustaría agendar una nueva consulta con nuestros especialistas?`,
      [
        { id: "btn_reservar", title: "📅 Reservar cita" },
        { id: "btn_info", title: "📞 Info clínica" },
      ],
      undefined,
      "Gestión de Citas",
      phoneNumberId
    );
  }

  if (upcoming.length === 1) {
    const appt = upcoming[0];
    const tz = clinic.timezone || CLINIC_TIMEZONE;
    const dt = appt.start_time ? DateTime.fromISO(appt.start_time, { zone: tz }) : null;
    const nowClinic = DateTime.now().setZone(tz);

    const rawDateStr = dt && dt.isValid
      ? dt.setLocale("es").toFormat("EEEE, d 'de' MMMM 'a las' HH:mm 'h'")
      : appt.appointment_date;
    const fechaLabel = rawDateStr.charAt(0).toUpperCase() + rawDateStr.slice(1);
    const docLabel = appt.doctor_name || "Especialista";
    const reasonLabel = appt.reason || "Consulta General";

    // Política de 4 horas
    if (dt && dt.isValid && dt <= nowClinic.plus({ hours: 4 })) {
      return sendTextMessage(
        to,
        `⚠️ *Aviso de Gestión de Cita — ${clinic.nombre_clinica}*\n\n` +
        `Hemos localizado tu cita con *${docLabel}* para el *${fechaLabel}* (en menos de 4 horas).\n\n` +
        `Por política del centro, las anulaciones o modificaciones con menos de 4 horas de antelación no pueden realizarse automáticamente por WhatsApp. Por favor, comunícate directamente con recepción al 📞 *${clinic.telefono}*. 🦷`,
        phoneNumberId
      );
    }

    if (preferredAction === "cancel") {
      return sendInteractiveButtons(
        to,
        `⚠️ *Confirmación de Cancelación*\n\n` +
        `¿Confirmas que deseas anular tu cita del *${fechaLabel}* con *${docLabel}* en *${clinic.nombre_clinica}*?\n\n` +
        `Al anularla, tu turno se liberará de inmediato en el calendario.`,
        [
          { id: `btn_cancelar_${appt.id}`, title: "🗑️ Sí, anular cita" },
          { id: `btn_keep_${appt.id}`, title: "❌ No, mantener cita" },
        ],
        undefined,
        "Anular Cita",
        phoneNumberId
      );
    }

    return sendInteractiveButtons(
      to,
      `📋 *Tu cita activa en ${clinic.nombre_clinica}:*\n\n` +
      `• 📅 *Fecha:* ${fechaLabel}\n` +
      `• 👨‍⚕️ *Doctor:* ${docLabel}\n` +
      `• 🦷 *Tratamiento:* ${reasonLabel}\n\n` +
      `¿Qué gestión deseas realizar con tu cita?`,
      [
        { id: `btn_modificar_${appt.id}`, title: "✏️ Modificar fecha" },
        { id: `btn_cancelar_ask_${appt.id}`, title: "🗑️ Anular cita" },
        { id: `btn_keep_${appt.id}`, title: "✅ Mantener cita" },
      ],
      undefined,
      "Gestión de Citas",
      phoneNumberId
    );
  }

  // Múltiples citas activas: lista interactiva para elegir cuál gestionar (Pantalla BUSCAR_CITA)
  const rows = upcoming.slice(0, 10).map((a) => {
    const dt = a.start_time
      ? DateTime.fromISO(a.start_time, { zone: clinic.timezone || CLINIC_TIMEZONE })
      : null;
    const fechaStr = dt && dt.isValid
      ? dt.setLocale("es").toFormat("dd/MM HH:mm'h'")
      : a.appointment_date;
    return {
      id: `manage_appt_${a.id}`,
      title: `📅 ${fechaStr}`.slice(0, 24),
      description: `${a.patient_name || patientName} · ${a.doctor_name || "Doctor"}`.slice(0, 72),
    };
  });

  return sendInteractiveList(
    to,
    `Hemos encontrado *${upcoming.length} citas activas* asociadas a tu número en *${clinic.nombre_clinica}*.\n\n` +
    `Por favor, selecciona a continuación cuál de ellas deseas gestionar:`,
    "📋 Seleccionar cita",
    [
      {
        title: "Tus citas activas",
        rows,
      },
    ],
    "Mis Citas",
    `${clinic.nombre_clinica} · Cuidado Dental`,
    phoneNumberId
  );
}

/**
 * PANTALLA CANCELAR_CITA: Preguntar Confirmación
 */
export async function handleReplicaCancelConfirmation(
  to: string,
  clinic: any,
  phoneNumberId?: string,
  apptId?: string
) {
  let appt: AppointmentRecord | null = null;
  if (apptId) {
    appt = await getAppointmentById(apptId);
  }
  if (!appt) {
    const upcoming = await getUpcomingAppointments(to, clinic.id_clinica, 0);
    if (upcoming.length > 0) appt = upcoming[0];
  }

  if (!appt) {
    return sendTextMessage(
      to,
      `ℹ️ No hemos encontrado la cita seleccionada para cancelar. Escribe *"Gestionar"* para ver tus citas activas.`,
      phoneNumberId
    );
  }

  const tz = clinic.timezone || CLINIC_TIMEZONE;
  const dt = appt.start_time ? DateTime.fromISO(appt.start_time, { zone: tz }) : null;
  const fechaStr = dt && dt.isValid
    ? dt.setLocale("es").toFormat("EEEE d 'de' MMMM 'a las' HH:mm 'h'")
    : appt.appointment_date;

  return sendInteractiveButtons(
    to,
    `⚠️ *Confirmación de Cancelación*\n\n` +
    `¿Estás seguro/a de que deseas anular tu cita del *${fechaStr}* en *${clinic.nombre_clinica}*?\n\n` +
    `Al confirmar, tu hueco se liberará inmediatamente para otros pacientes.`,
    [
      { id: `btn_cancelar_${appt.id}`, title: "🗑️ Sí, anular cita" },
      { id: `btn_keep_${appt.id}`, title: "❌ No, mantener cita" },
    ],
    undefined,
    "Anular Cita",
    phoneNumberId
  );
}

/**
 * EJECUTAR CANCELACIÓN: Borrar de Google Calendar, DB y disparar Slot Recovery
 */
export async function executeReplicaCancellation(
  to: string,
  clinic: any,
  phoneNumberId?: string,
  apptId?: string,
  patientName: string = "Paciente"
) {
  let appt: AppointmentRecord | null = null;
  if (apptId) {
    appt = await getAppointmentById(apptId);
  }
  if (!appt) {
    const upcoming = await getUpcomingAppointments(to, clinic.id_clinica, 0);
    if (upcoming.length > 0) appt = upcoming[0];
  }

  if (appt) {
    await deleteCalendarAppointment(
      appt.google_calendar_event_id,
      appt.start_time,
      to
    );
    if (appt.id) {
      await updateAppointmentRecord(appt.id, { status: "CANCELLED" });

      const cancelDate = appt.appointment_date || (appt.start_time ? appt.start_time.split("T")[0] : "");
      const cancelTime = appt.start_time && appt.start_time.includes("T")
        ? appt.start_time.split("T")[1].slice(0, 5)
        : "10:00";

      triggerSlotRecovery({
        cancelledAppointmentId: appt.id,
        date: cancelDate,
        time: cancelTime,
        workerId: (await resolverTrabajador(clinic.id_clinica, appt.worker_id ?? appt.doctor_name)) ?? 0,
        clinicId: clinic.id_clinica || 1,
        clinicName: clinic.nombre_clinica,
        targetPhoneId: phoneNumberId || clinic.phone_number_id,
        cancelledPatientPhone: to,
      }).catch((err) => console.error("[Bot Engine] Error disparando Slot Recovery:", err));
    }

    clearSlotsCache(appt.appointment_date);

    await updateSession({
      patientPhone: to,
      selectedAppointmentId: undefined,
      selectedCalendarEventId: undefined,
    });

    const startDt = appt.start_time
      ? DateTime.fromISO(appt.start_time, { zone: clinic.timezone || CLINIC_TIMEZONE })
      : null;
    const fechaLabel = startDt && startDt.isValid
      ? startDt.setLocale("es").toFormat("dd/MM/yyyy 'a las' HH:mm 'h'")
      : appt.appointment_date;

    return sendTextMessage(
      to,
      `🗑️ *Tu cita en ${clinic.nombre_clinica} ha sido cancelada con éxito.*\n\n` +
      `• 👤 *Paciente:* ${appt.patient_name || patientName}\n` +
      `• 📅 *Cita cancelada:* ${fechaLabel}\n` +
      `• 👨‍⚕️ *Doctor:* ${appt.doctor_name || "Especialista"}\n` +
      `• 📍 *Ubicación:* ${clinic.nombre_clinica}\n\n` +
      `El hueco en el calendario ha quedado liberado. Si deseas volver a agendar en el futuro, escribe *"Reservar"*. ¡Muchas gracias! 🦷`,
      phoneNumberId
    );
  }

  return sendTextMessage(
    to,
    `ℹ️ No hemos encontrado ninguna cita activa para cancelar en *${clinic.nombre_clinica}*.`,
    phoneNumberId
  );
}

/**
 * PANTALLA MODIFICAR_CITA: Mostrar nuevos huecos disponibles
 */
export async function startReplicaRescheduleFlow(
  to: string,
  clinic: any,
  phoneNumberId?: string,
  apptId?: string,
  patientName: string = "Paciente"
) {
  let appt: AppointmentRecord | null = null;
  if (apptId) {
    appt = await getAppointmentById(apptId);
  }
  if (!appt) {
    const upcoming = await getUpcomingAppointments(to, clinic.id_clinica, 0);
    if (upcoming.length > 0) appt = upcoming[0];
  }

  if (!appt) {
    return sendTextMessage(
      to,
      `ℹ️ No hemos localizado la cita a modificar. Escribe *"Gestionar"* para ver tus citas activas.`,
      phoneNumberId
    );
  }

  const tz = clinic.timezone || CLINIC_TIMEZONE;
  const now = DateTime.now().setZone(tz);
  let day1 = now.plus({ days: 1 });
  if (day1.weekday > 5) day1 = day1.plus({ days: day1.weekday === 6 ? 2 : 1 });
  let day2 = day1.plus({ days: 1 });
  if (day2.weekday > 5) day2 = day2.plus({ days: day2.weekday === 6 ? 2 : 1 });

  const date1Str = day1.toISODate()!;
  const date2Str = day2.toISODate()!;

  let slotsDay1: any[] = [];
  let slotsDay2: any[] = [];

  try {
    slotsDay1 = await getAvailableSlots(date1Str, undefined, undefined, undefined, clinic.id_clinica);
  } catch (e) {
    console.warn("[Bot Engine] Error slots día 1:", e);
  }
  try {
    slotsDay2 = await getAvailableSlots(date2Str, undefined, undefined, undefined, clinic.id_clinica);
  } catch (e) {
    console.warn("[Bot Engine] Error slots día 2:", e);
  }

  if (slotsDay1.length === 0) {
    slotsDay1 = [{ timeLabel: "09:30" }, { timeLabel: "11:30" }, { timeLabel: "16:30" }, { timeLabel: "18:00" }];
  }
  if (slotsDay2.length === 0) {
    slotsDay2 = [{ timeLabel: "10:00" }, { timeLabel: "12:00" }, { timeLabel: "17:00" }];
  }

  const day1Label = day1.setLocale("es").toFormat("EEEE d LLL");
  const day1Cap = day1Label.charAt(0).toUpperCase() + day1Label.slice(1);
  const day2Label = day2.setLocale("es").toFormat("EEEE d LLL");
  const day2Cap = day2Label.charAt(0).toUpperCase() + day2Label.slice(1);

  const rowsDay1 = slotsDay1.slice(0, 5).map((s) => ({
    id: `reschedule_${appt!.id}_${date1Str}_${s.timeLabel}`,
    title: `🕒 ${s.timeLabel} h`.slice(0, 24),
    description: `${day1Cap} · ${appt!.doctor_name || "Especialista"}`.slice(0, 72),
  }));

  const rowsDay2 = slotsDay2.slice(0, 4).map((s) => ({
    id: `reschedule_${appt!.id}_${date2Str}_${s.timeLabel}`,
    title: `🕒 ${s.timeLabel} h`.slice(0, 24),
    description: `${day2Cap} · ${appt!.doctor_name || "Especialista"}`.slice(0, 72),
  }));

  const sections: Array<{ title: string; rows: any[] }> = [
    { title: `📅 ${day1Cap}`.slice(0, 24), rows: rowsDay1 },
  ];
  if (rowsDay2.length > 0) {
    sections.push({ title: `📅 ${day2Cap}`.slice(0, 24), rows: rowsDay2 });
  }

  return sendInteractiveList(
    to,
    `🔄 *Modificar Cita — ${clinic.nombre_clinica}*\n\n` +
    `Selecciona a continuación el nuevo día y horario disponible para reagendar tu consulta médica:`,
    "🕒 Nuevos horarios",
    sections,
    "Reagendar Cita",
    `${clinic.nombre_clinica} · Cuidado Dental`,
    phoneNumberId
  );
}

/**
 * EJECUTAR MODIFICACIÓN: Actualizar Calendar y Supabase
 */
export async function executeReplicaReschedule(
  to: string,
  clinic: any,
  phoneNumberId?: string,
  rescheduleButtonId: string = "",
  patientName: string = "Paciente"
) {
  const parts = rescheduleButtonId.replace("reschedule_", "").split("_");
  const apptId = parts[0];
  const newDate = parts[1];
  const newHour = parts[2] || "10:00";

  let appt: AppointmentRecord | null = null;
  if (apptId) {
    appt = await getAppointmentById(apptId);
  }
  if (!appt) {
    const upcoming = await getUpcomingAppointments(to, clinic.id_clinica, 0);
    if (upcoming.length > 0) appt = upcoming[0];
  }

  if (!appt || !appt.id) {
    return sendTextMessage(
      to,
      `ℹ️ No pudimos encontrar la cita para reagendar. Escribe *"Gestionar"* para ver tus citas activas.`,
      phoneNumberId
    );
  }

  const tz = clinic.timezone || CLINIC_TIMEZONE;
  const startDt = DateTime.fromISO(`${newDate}T${newHour}:00`, { zone: tz });
  const endDt = startDt.isValid ? startDt.plus({ minutes: 30 }) : null;
  const startIso = startDt.isValid ? startDt.toISO()! : "";
  const endIso = endDt && endDt.isValid ? endDt.toISO()! : "";

  if (appt.google_calendar_event_id && startIso && endIso) {
    try {
      await updateCalendarAppointment(
        appt.google_calendar_event_id,
        startIso,
        endIso,
        to,
        appt.start_time
      );
    } catch (err) {
      console.error("[Bot Engine] Error actualizando Calendar en reschedule:", err);
    }
  }

  await updateAppointmentRecord(appt.id, {
    appointment_date: newDate,
    start_time: startIso,
    end_time: endIso,
    status: "CONFIRMED",
  });

  clearSlotsCache(appt.appointment_date);
  clearSlotsCache(newDate);

  const fechaFormateada = startDt.isValid
    ? startDt.setLocale("es").toFormat("EEEE, d 'de' MMMM 'de' yyyy")
    : newDate;
  const fechaCap = fechaFormateada.charAt(0).toUpperCase() + fechaFormateada.slice(1);

  return sendTextMessage(
    to,
    `🔄 *¡Tu cita ha sido modificada con éxito en ${clinic.nombre_clinica}!* 🦷\n\n` +
    `• 👤 *Paciente:* ${appt.patient_name || patientName}\n` +
    `• 📅 *Nueva Fecha:* ${fechaCap}\n` +
    `• ⏰ *Nueva Hora:* ${newHour} h\n` +
    `• 👨‍⚕️ *Doctor:* ${appt.doctor_name || "Especialista"}\n` +
    `• 📍 *Ubicación:* ${clinic.nombre_clinica}\n\n` +
    `Tu agenda ha sido actualizada correctamente. ¡Te esperamos! ✨`,
    phoneNumberId
  );
}

/**
 * Enrutador hacia la réplica de Agendar Cita (Retrocompatible)
 */
export async function sendDirectBookingFlow(
  to: string,
  clinicId: number = 1,
  phoneNumberId?: string,
  clinicName: string = "Clinicnova"
) {
  return startReplicaBookingFlow(to, { id_clinica: clinicId, nombre_clinica: clinicName }, phoneNumberId);
}

/**
 * Enrutador hacia la réplica de Gestionar Cita (Retrocompatible)
 */
export async function sendDirectManageFlow(
  to: string,
  clinicId: number = 1,
  phoneNumberId?: string,
  clinicName: string = "Clinicnova"
) {
  return startReplicaManageFlow(to, { id_clinica: clinicId, nombre_clinica: clinicName }, phoneNumberId);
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
            workerId: (await resolverTrabajador(clinic.id_clinica, appt.worker_id ?? appt.doctor_name)) ?? 0,
            clinicId: clinic.id_clinica || 1,
            clinicName: clinic.nombre_clinica,
            targetPhoneId: phoneNumberId || clinic.phone_number_id,
            cancelledPatientPhone: from,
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
  const workerId = (await resolverTrabajador(clinic.id_clinica, rawDoctor)) ?? 1;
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


/**
 * ¿Tiene este teléfono una oferta del Motor Anti-Huecos pendiente o recién adjudicada?
 * Se usa para no confundir textos con "adelantar"/"mantener" con respuestas a la oferta.
 */
async function phoneHasSlotOffer(phone: string): Promise<boolean> {
  if (!supabase) return false;
  const normFrom = phone.replace(/\D/g, "");
  const shortFrom = normFrom.startsWith("34") ? normFrom.slice(2) : normFrom;
  try {
    const { data } = await supabase
      .from("citas_generadas_v2")
      .select("id_cita")
      .or(`telefono.eq.${normFrom},telefono.eq.${shortFrom},telefono.eq.+${normFrom}`)
      .like("notas", "%[oferta_adelanto_%")
      .limit(1);
    return Boolean(data && data.length > 0);
  } catch {
    return false;
  }
}

/**
 * Responde con el asistente IA y ejecuta la acción que decide:
 * responder · reservar (portal) · gestionar (portal) · derivar (pausa el bot y avisa a recepción en el chat).
 * Devuelve null si la IA no está disponible para que el bot siga con su flujo normal.
 */
async function handleFreeTextWithAI({
  from,
  text,
  patientName,
  clinic,
  targetPhoneId,
}: {
  from: string;
  text: string;
  patientName?: string;
  clinic: any;
  targetPhoneId?: string;
}) {
  let doctors: Array<{ nombre: string; especialidad?: string | null }> = [];
  try {
    if (supabase) {
      const { data } = await supabase
        .from("trabajadores_v2")
        .select("nombre, especialidad")
        .eq("id_clinica", clinic.id_clinica)
        .eq("activo", true);
      doctors = (data || []).filter((d: any) => d?.nombre);
    }
  } catch {
    // sin equipo: la IA responde con el resto de datos
  }

  const decision = await askClinicAssistant({
    clinic,
    text,
    patientName,
    doctors,
    treatments: FLOW_REPLICA_TREATMENTS.map((t) => t.fullTitle.replace(/^[^A-Za-zÁÉÍÓÚáéíóúÑñ]+/, "")),
  });
  if (!decision) return null;

  await sendTextMessage(from, decision.respuesta, targetPhoneId);

  if (decision.accion === "reservar" || decision.accion === "gestionar") {
    return sendPatientPortalInvitation({
      to: from,
      clinic,
      patientName,
      phoneNumberId: targetPhoneId,
      mode: decision.accion === "reservar" ? "booking" : "manage",
    });
  }

  if (decision.accion === "derivar") {
    const minutos = Number(clinic.asistente_ia_derivar_minutos) > 0 ? Number(clinic.asistente_ia_derivar_minutos) : 240;
    await toggleChatTakeover(from, true, minutos, clinic.id_clinica);
    try {
      const { recordChatMessage } = await import("./chat-store");
      await recordChatMessage({
        phone: from,
        sender: "bot",
        text: "🤝 [Asistente IA] Conversación derivada a recepción: el bot queda en pausa hasta que alguien responda.",
        metadata: { type: "ai_handoff", question: text.slice(0, 300) },
      });
    } catch {
      // ignorar
    }
  }

  return { status: "ai_" + decision.accion };
}
