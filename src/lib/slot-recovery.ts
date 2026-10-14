import { supabase, mapWorkerIdToDoctorName, getWorkerNameById } from "./supabase";
import { sendInteractiveButtons, sendTextMessage, sendOfficialSlotRecoveryTemplate } from "./whatsapp";
import { updateCalendarAppointment } from "./google-calendar";
import { getCalendarIntegrationLinks } from "./calendar-links";
import { DateTime } from "luxon";

interface SlotRecoveryCandidate {
  id_cita: number;
  nombre_cliente: string;
  telefono: string;
  fecha: string;
  motivo?: string;
  notas?: string;
}

interface ActiveRecoveryClaim {
  slotDate: string;
  slotTime: string;
  displayDate: string;
  displayTime: string;
  workerId: number;
  doctorName: string;
  clinicId: number;
  clinicName: string;
  claimedByCitaId?: number;
  claimed: boolean;
  createdAt: number;
}

// Registro en memoria de huecos activos en proceso de recuperación
const activeClaims = new Map<string, ActiveRecoveryClaim>();

// Limpieza automática de claims con más de 24 horas
setInterval(() => {
  const now = Date.now();
  for (const [key, claim] of activeClaims.entries()) {
    if (now - claim.createdAt > 24 * 60 * 60 * 1000) {
      activeClaims.delete(key);
    }
  }
}, 60 * 60 * 1000);

function formatSpanishDate(isoDateOrString: string): string {
  try {
    const clean = isoDateOrString.includes("T") ? isoDateOrString.split("T")[0] : isoDateOrString;
    const dt = DateTime.fromISO(clean, { zone: "Europe/Madrid" });
    if (dt.isValid) {
      const days = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
      const months = [
        "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
        "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
      ];
      const dayName = days[dt.weekday % 7];
      const monthName = months[dt.month - 1];
      return `${dayName}, ${dt.day} de ${monthName}`;
    }
  } catch {}
  return isoDateOrString;
}

/**
 * Dispara el Motor Anti-Huecos al cancelarse una cita
 * Busca hasta 3 candidatos que tengan cita en días posteriores y les ofrece adelantarla
 */
export async function triggerSlotRecovery({
  cancelledAppointmentId,
  date,
  time,
  workerId = 1,
  clinicId = 1,
  clinicName = "ClinicNova",
  targetPhoneId,
}: {
  cancelledAppointmentId?: string | number;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  workerId?: number;
  clinicId?: number;
  clinicName?: string;
  targetPhoneId?: string;
}): Promise<{ triggered: boolean; candidatesCount: number }> {
  try {
    console.log(`[Slot Recovery] ⚡ Iniciando motor para hueco liberado: ${date} ${time} (Clínica #${clinicId}, Doctor #${workerId})`);

    // 1. Validar que la fecha del hueco no esté en el pasado
    const slotIso = `${date}T${time}:00`;
    const slotDt = DateTime.fromISO(slotIso, { zone: "Europe/Madrid" });
    const nowDt = DateTime.now().setZone("Europe/Madrid");

    if (slotDt < nowDt) {
      console.log("[Slot Recovery] El hueco liberado ya pertenece al pasado. Omitiendo.");
      return { triggered: false, candidatesCount: 0 };
    }

    const cleanDateOnly = slotDt.toISODate()!;
    const cleanTimeOnly = slotDt.toFormat("HH:mm");
    const displayDate = formatSpanishDate(cleanDateOnly);
    const displayTime = cleanTimeOnly;
    const doctorName = await getWorkerNameById(workerId);

    // Token único para este hueco liberado (idempotencia y control de concurrencia)
    const claimToken = `slot_${clinicId}_${cleanDateOnly.replace(/-/g, "")}_${cleanTimeOnly.replace(/:/g, "")}_${workerId}`;

    activeClaims.set(claimToken, {
      slotDate: cleanDateOnly,
      slotTime: cleanTimeOnly,
      displayDate,
      displayTime,
      workerId,
      doctorName,
      clinicId,
      clinicName,
      claimed: false,
      createdAt: Date.now(),
    });

    if (!supabase) {
      return { triggered: true, candidatesCount: 0 };
    }

    // 2. Buscar en Supabase pacientes candidatos:
    // Citas posteriores al hueco liberado (desde el hueco liberado hasta +14 días)
    const searchStartIso = slotDt.toISO()!;
    const searchEndIso = slotDt.plus({ days: 14 }).endOf("day").toISO()!;

    // 2. Buscar en Supabase pacientes candidatos:
    // Primero: buscar candidatos asignados al mismo especialista
    let rawCandidates: any[] = [];
    if (workerId) {
      const { data: sameDoctorCandidates } = await supabase
        .from("citas_generadas_v2")
        .select("id_cita, nombre_cliente, telefono, fecha, motivo, id_trabajador, notas")
        .eq("id_clinica", clinicId)
        .in("estado", ["Confirmada", "confirmada", "Pendiente", "pendiente"])
        .gt("fecha", searchStartIso)
        .lte("fecha", searchEndIso)
        .eq("id_trabajador", workerId)
        .order("fecha", { ascending: true })
        .limit(6);
      if (sameDoctorCandidates) {
        rawCandidates.push(...sameDoctorCandidates);
      }
    }

    // Si hay menos de 3 candidatos del mismo especialista, ampliar a citas de toda la clínica
    if (rawCandidates.length < 3) {
      const { data: clinicWideCandidates } = await supabase
        .from("citas_generadas_v2")
        .select("id_cita, nombre_cliente, telefono, fecha, motivo, id_trabajador, notas")
        .eq("id_clinica", clinicId)
        .in("estado", ["Confirmada", "confirmada", "Pendiente", "pendiente"])
        .gt("fecha", searchStartIso)
        .lte("fecha", searchEndIso)
        .order("fecha", { ascending: true })
        .limit(6);

      if (clinicWideCandidates && clinicWideCandidates.length > 0) {
        const existingIds = new Set(rawCandidates.map((c) => c.id_cita));
        for (const c of clinicWideCandidates) {
          if (!existingIds.has(c.id_cita)) {
            rawCandidates.push(c);
            existingIds.add(c.id_cita);
          }
        }
      }
    }

    if (!rawCandidates || rawCandidates.length === 0) {
      console.log("[Slot Recovery] No se encontraron candidatos con citas próximas para este hueco.");
      return { triggered: true, candidatesCount: 0 };
    }

    // Filtrar candidatos para omitir la cita cancelada y deduplicar teléfonos
    const seenPhones = new Set<string>();
    const candidates: SlotRecoveryCandidate[] = [];

    for (const c of rawCandidates) {
      if (cancelledAppointmentId && String(c.id_cita) === String(cancelledAppointmentId)) continue;
      if (!c.fecha || c.fecha <= searchStartIso) continue;
      if (!c.telefono) continue;

      let normPhone = c.telefono.replace(/\D/g, "");
      if (normPhone.length === 9) normPhone = `34${normPhone}`;
      if (normPhone.length < 8) continue;
      if (seenPhones.has(normPhone)) continue;

      seenPhones.add(normPhone);
      candidates.push({ ...c, telefono: normPhone });
      if (candidates.length >= 3) break; // Máximo 3 candidatos concurrentes como acordado
    }

    console.log(`[Slot Recovery] Encontrados ${candidates.length} candidatos ideales para adelantar cita.`);

    // 3. Enviar oferta de adelanto por WhatsApp (Botones interactivos prioritarios con fallback a plantilla)
    for (const candidate of candidates) {
      const origDateStr = formatSpanishDate(candidate.fecha);
      const origTimeStr = candidate.fecha.includes("T") ? candidate.fecha.split("T")[1].slice(0, 5) : "hora fijada";
      let candidatePhone = candidate.telefono.replace(/\D/g, "");
      if (candidatePhone.length === 9) candidatePhone = `34${candidatePhone}`;

      // Persistir token de oferta en Supabase para tolerancia total a reinicios Serverless
      if (supabase) {
        try {
          const baseNotas = candidate.notas || candidate.motivo || "";
          await supabase
            .from("citas_generadas_v2")
            .update({
              notas: `${baseNotas} | [oferta_adelanto_pendiente:${claimToken}]`.trim()
            })
            .eq("id_cita", candidate.id_cita);
        } catch {}
      }

      // 1. Intentar enviar primero por botones interactivos de 1 clic (título estrictamente <= 20 caracteres)
      let interactiveSent = false;
      const bodyText =
        `Hola *${candidate.nombre_cliente || "Paciente"}*, te escribimos de *${clinicName}*.\n\n` +
        `⚡ *¡Se acaba de liberar un hueco prioritario!*\n` +
        `El *${doctorName}* tiene disponibilidad para:\n` +
        `📅 *${displayDate}* a las *${displayTime} h*.\n\n` +
        `Como tienes tu cita programada para el *${origDateStr}* a las *${origTimeStr} h*, ` +
        `¿te gustaría *adelantar tu cita* a esta nueva fecha y no tener que esperar?\n\n` +
        `_(La plaza se adjudica al primer paciente que confirme)_`;

      const buttons = [
        { id: `rec_yes_${candidate.id_cita}_${claimToken}`, title: "⚡ Sí, adelantar" },
        { id: `rec_no_${candidate.id_cita}`, title: "Mantener mi cita" },
      ];

      try {
        const btnRes = await sendInteractiveButtons(
          candidatePhone,
          bodyText,
          buttons,
          "⚡ Oportunidad de cita",
          `${clinicName} · Citas Prioritarias`,
          targetPhoneId
        );
        if (btnRes && (btnRes.messages || btnRes.id) && !btnRes.error) {
          interactiveSent = true;
          console.log(`[Slot Recovery] 📤 Botones interactivos de adelanto enviados a ${candidate.nombre_cliente} (${candidatePhone})`);
        }
      } catch (btnErr) {
        console.warn("[Slot Recovery] Error enviando botones interactivos:", btnErr);
      }

      // 2. Si falló interactivo (por ejemplo, ventana de 24h cerrada en Meta), recurrir a Plantilla Oficial
      if (!interactiveSent) {
        try {
          const tplRes = await sendOfficialSlotRecoveryTemplate({
            to: candidatePhone,
            patientName: candidate.nombre_cliente || "Paciente",
            clinicName,
            doctorName,
            newDate: displayDate,
            newTime: `${displayTime}h`,
            origDate: origDateStr,
            origTime: `${origTimeStr}h`,
            phoneNumberId: targetPhoneId,
          });

          if (tplRes && (tplRes.messages || tplRes.id) && !tplRes.error) {
            console.log(`[Slot Recovery] 📤 Plantilla oficial 'adelanto_cita_prioritaria' enviada con éxito como fallback a ${candidate.nombre_cliente} (${candidatePhone})`);
          }
        } catch (err) {
          console.warn("[Slot Recovery] Error en plantilla de fallback:", err);
        }
      }
    }

    return { triggered: true, candidatesCount: candidates.length };
  } catch (error) {
    console.error("[Slot Recovery] Excepción ejecutando motor anti-huecos:", error);
    return { triggered: false, candidatesCount: 0 };
  }
}

/**
 * Procesa la respuesta de un paciente cuando pulsa "⚡ Sí, adelantar cita"
 * Control atómico de concurrencia para evitar sobre-reserva de hueco
 */
export async function handleClaimRecoveredSlot({
  candidateCitaId,
  claimToken,
  fromPhone,
  targetPhoneId,
}: {
  candidateCitaId: string | number;
  claimToken: string;
  fromPhone: string;
  targetPhoneId?: string;
}) {
  const claim = activeClaims.get(claimToken);

  // 1. CONTROL DE CONCURRENCIA: ¿Ya fue reclamado este hueco por otro paciente?
  if (claim && claim.claimed && claim.claimedByCitaId !== Number(candidateCitaId)) {
    console.log(`[Slot Recovery] 🔒 Hueco ${claimToken} ya fue adjudicado a la cita #${claim.claimedByCitaId}.`);

    return sendTextMessage(
      fromPhone,
      `¡Muchas gracias por tu interés!\n\n` +
      `Justo otro paciente acaba de confirmar este hueco hace un instante.\n\n` +
      `No te preocupes: tu cita programada sigue *100% confirmada y asegurada*. ` +
      `¡Te avisaremos si surge otra oportunidad! 👍`,
      targetPhoneId
    );
  }

  // 2. Obtener datos de la cita candidata
  if (!supabase) return null;

  const { data: candidateCita } = await supabase
    .from("citas_generadas_v2")
    .select("*")
    .eq("id_cita", Number(candidateCitaId))
    .single();

  if (!candidateCita) {
    return sendTextMessage(
      fromPhone,
      "No hemos podido localizar los datos de tu cita. Por favor contáctanos directamente.",
      targetPhoneId
    );
  }

  // Marcar como reclamado atómicamente
  if (claim) {
    claim.claimed = true;
    claim.claimedByCitaId = Number(candidateCitaId);
  }

  let tokenDate = "";
  let tokenTime = "";
  let tokenWorkerId = 1;

  if (claimToken && claimToken.startsWith("slot_")) {
    const parts = claimToken.split("_");
    if (parts.length >= 4) {
      const rawD = parts[2];
      const rawT = parts[3];
      if (rawD && rawD.length === 8) {
        tokenDate = `${rawD.slice(0, 4)}-${rawD.slice(4, 6)}-${rawD.slice(6, 8)}`;
      }
      if (rawT && rawT.length === 4) {
        tokenTime = `${rawT.slice(0, 2)}:${rawT.slice(2, 4)}`;
      }
      if (parts[4]) {
        tokenWorkerId = parseInt(parts[4]) || 1;
      }
    }
  }

  const newDate = claim?.slotDate || tokenDate || DateTime.now().setZone("Europe/Madrid").toISODate()!;
  const newTime = claim?.slotTime || tokenTime || "11:30";
  const displayDate = claim?.displayDate || formatSpanishDate(newDate);
  const displayTime = claim?.displayTime || newTime;
  const clinicName = claim?.clinicName || "ClinicNova";
  const doctorName = claim?.doctorName || (await getWorkerNameById(tokenWorkerId)) || "Dr. Jose Gabriel";

  const dtStart = DateTime.fromISO(`${newDate}T${newTime}:00`, { zone: "Europe/Madrid" });
  const newIsoStart = dtStart.isValid ? dtStart.toISO()! : `${newDate}T${newTime}:00+02:00`;
  const dtEnd = dtStart.isValid ? dtStart.plus({ minutes: 30 }) : null;
  const newIsoEnd = dtEnd && dtEnd.isValid ? dtEnd.toISO()! : newIsoStart;

  // 3. Actualizar la cita en Supabase a la nueva fecha y estado 'Confirmada'
  const prevDateStr = formatSpanishDate(candidateCita.fecha);
  const prevTimeStr = candidateCita.fecha.includes("T") ? candidateCita.fecha.split("T")[1].slice(0, 5) : "";
  const notaAdelantada = `${candidateCita.notas || ""} | ⚡ Cita adelantada por Motor Anti-Huecos desde ${prevDateStr} ${prevTimeStr}`.trim();

  await supabase
    .from("citas_generadas_v2")
    .update({
      fecha: newIsoStart,
      fecha_fin: newIsoEnd,
      estado: "Confirmada",
      id_trabajador: tokenWorkerId,
      notas: notaAdelantada,
      updated_at: new Date().toISOString(),
    })
    .eq("id_cita", Number(candidateCitaId));

  // 4. Actualizar Google Calendar si existe evento previo
  if (candidateCita.id_googlecalendar) {
    try {
      await updateCalendarAppointment(
        candidateCita.id_googlecalendar,
        newIsoStart,
        newIsoEnd
      );
    } catch (e) {
      console.error("[Slot Recovery] Error actualizando evento de Google Calendar:", e);
    }
  }

  // 5. Notificar al paciente ganador con mensaje de confirmación
  const calLinks = getCalendarIntegrationLinks({
    id: candidateCitaId,
    title: `Cita Dental en ${clinicName} - ${doctorName}`,
    description: `Cita dental adelantada con ${doctorName}.\nPaciente: ${candidateCita.nombre_cliente || "Paciente"}.\nClínica: ${clinicName}`,
    location: clinicName,
    startIso: newIsoStart,
    endIso: newIsoEnd,
  });

  await sendTextMessage(
    fromPhone,
    `🎉 *¡Cita adelantada con éxito!*\n\n` +
    `Tu cita en *${clinicName}* con el *${doctorName}* ha quedado reprogramada para:\n` +
    `📅 *${displayDate}* a las *${displayTime} h*.\n\n` +
    `Tu cita anterior del ${prevDateStr} ha quedado liberada.\n` +
    `📍 *Lugar:* ${clinicName}\n\n` +
    `${calLinks.whatsAppSnippet}\n\n` +
    `¡Te esperamos con todo preparado! 🦷✨`,
    targetPhoneId
  );

  // 6. Notificar al Director / Recepción de la clínica sobre la recuperación del hueco
  try {
    const directorPhone = process.env.DIRECTOR_PHONE || process.env.ADMIN_WHATSAPP || "";
    if (directorPhone) {
      await sendTextMessage(
        directorPhone,
        `⚡ *¡HUECO RECUPERADO AUTOMÁTICAMENTE!*\n\n` +
        `El paciente *${candidateCita.nombre_cliente}* (+${fromPhone}) ha aceptado adelantar su cita:\n` +
        `📅 *Nueva cita:* ${displayDate} a las ${displayTime} h\n` +
        `👨‍⚕️ *Doctor:* ${doctorName}\n` +
        `💰 *Impacto:* Sillón ocupado y facturación protegida al 100% sin llamadas de recepción.`,
        targetPhoneId
      );
    }
  } catch {}

  console.log(`[Slot Recovery] ✅ Cita #${candidateCitaId} adelantada con éxito al hueco ${newDate} ${newTime}`);
  return { success: true };
}

/**
 * Procesa cuando un paciente decide "Mantener mi cita"
 */
export async function handleDeclineRecoveredSlot({
  fromPhone,
  targetPhoneId,
}: {
  fromPhone: string;
  targetPhoneId?: string;
}) {
  return sendTextMessage(
    fromPhone,
    `Entendido. Mantenemos tu cita programada sin ningún cambio. ¡Muchas gracias y nos vemos pronto! 😊`,
    targetPhoneId
  );
}
