import { NextRequest, NextResponse } from "next/server";
import {
  supabase,
  getOrCreateCliente,
  getClinicByPhoneOrId,
  mapDoctorToWorkerId,
  mapWorkerIdToDoctorName,
  updateSession,
} from "@/lib/supabase";
import {
  sendTextMessage,
  sendInteractiveButtons,
  sendOfficialConfirmationTemplate,
  sendOfficialConfirmation48hTemplate,
  sendOfficialModificationTemplate,
  sendOfficialCancellationTemplate,
  sendPatientPortalInvitation,
} from "@/lib/whatsapp";
import {
  createCalendarAppointment,
  updateCalendarAppointment,
  deleteCalendarAppointment,
  clearSlotsCache,
} from "@/lib/google-calendar";
import { triggerSlotRecovery } from "@/lib/slot-recovery";
import { getCalendarIntegrationLinks } from "@/lib/calendar-links";
import { DateTime } from "luxon";
import { getDoctorPalette } from "@/lib/doctor-palette";

function normalizePhoneNumber(rawPhone: string): string | null {
  if (!rawPhone) return null;
  let digits = rawPhone.replace(/\D/g, "");
  if (!digits) return null;

  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }

  if (digits.length === 9 && (digits.startsWith("6") || digits.startsWith("7"))) {
    digits = `34${digits}`;
  }

  return digits;
}

function formatSpanishDate(isoDateOrString: string): string {
  try {
    const clean = isoDateOrString.includes("T") ? isoDateOrString.split("T")[0] : isoDateOrString;
    const dt = DateTime.fromISO(clean, { zone: "Europe/Madrid" });
    if (dt.isValid) {
      return dt.toFormat("dd/MM/yyyy");
    }
  } catch (e) {
    // fallback
  }
  return isoDateOrString;
}

function parseSafeDateTime(rawDate?: string, rawTime?: string, rawDuration: number = 30) {
  let cleanTime = (rawTime || "").trim();
  if (!cleanTime) cleanTime = "10:00";

  // Normalize time format
  if (/^\d{1,2}$/.test(cleanTime)) {
    cleanTime = `${cleanTime.padStart(2, "0")}:00`;
  } else if (/^\d{1,2}:\d{2}$/.test(cleanTime)) {
    const [h, m] = cleanTime.split(":");
    cleanTime = `${h.padStart(2, "0")}:${m}`;
  } else if (/^\d{1,2}:\d{2}:\d{2}$/.test(cleanTime)) {
    const [h, m] = cleanTime.split(":");
    cleanTime = `${h.padStart(2, "0")}:${m}`;
  } else {
    cleanTime = "10:00";
  }

  let cleanDate = (rawDate || "").trim();
  if (cleanDate.includes("T")) {
    cleanDate = cleanDate.split("T")[0];
  }
  if (!cleanDate || !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    cleanDate = DateTime.now().setZone("Europe/Madrid").toFormat("yyyy-MM-dd");
  }

  const durationMin = typeof rawDuration === "number" && rawDuration > 0 ? Number(rawDuration) : 30;

  const isoCombined = `${cleanDate}T${cleanTime}:00`;
  let dt = DateTime.fromISO(isoCombined, { zone: "Europe/Madrid" });
  if (!dt.isValid) {
    dt = DateTime.now().setZone("Europe/Madrid");
  }

  const endDt = dt.plus({ minutes: durationMin });

  return {
    dateOnly: cleanDate,
    timeOnly: cleanTime,
    durationMin,
    isoStart: dt.toISO() || `${cleanDate}T${cleanTime}:00.000Z`,
    isoEnd: endDt.toISO() || `${cleanDate}T${cleanTime}:${durationMin}.000Z`,
    gcalStart: `${cleanDate}T${cleanTime}:00+02:00`,
    gcalEnd: `${endDt.toFormat("yyyy-MM-dd'T'HH:mm:ss")}+02:00`,
    displayDate: formatSpanishDate(cleanDate),
    displayTime: cleanTime
  };
}

// GET: Cargar citas y doctores para el panel de administración
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const workerIdParam = searchParams.get("workerId") || searchParams.get("id_trabajador");
    const clinicIdParam = searchParams.get("clinicId") || searchParams.get("id_clinica") || "1";
    const clinicId = Number(clinicIdParam);
    const targetWorkerId = workerIdParam && workerIdParam !== "all" ? Number(workerIdParam) : null;

    // 1. Obtener doctores de la clínica
    let doctores: any[] = [];
    const workerMap = new Map<number, any>();
    try {
      const { data: workersData } = await supabase
        .from("trabajadores_v2")
        .select("*")
        .eq("id_clinica", clinicId)
        .order("id_trabajador", { ascending: true });

      if (workersData && workersData.length > 0) {
        doctores = workersData.map((w, index) => {
          const palette = getDoctorPalette(w.id_trabajador || index);
          const cleanName = (w.nombre || "").trim();
          const displayName = cleanName.startsWith("Dr") || cleanName.startsWith("Dra") || cleanName.startsWith("👨‍⚕️") || cleanName.startsWith("👩‍⚕️")
            ? cleanName
            : `Dr. ${cleanName}`;
          const docObj = {
            id_trabajador: w.id_trabajador,
            id_clinica: w.id_clinica,
            nombre: w.nombre,
            displayName,
            email: w.email || "",
            telefono: w.telefono || "",
            rol: w.rol || "doctor",
            especialidad: w.especialidad || "Odontología General",
            activo: w.activo !== false,
            palette,
          };
          workerMap.set(w.id_trabajador, docObj);
          return docObj;
        });
      }
    } catch (wErr) {
      console.warn("[Citas API] Error obteniendo doctores:", wErr);
    }

    // 2. Query de citas filtrada estrictamente por clínica (Aislamiento Multi-inquilino)
    let query = supabase
      .from("citas_generadas_v2")
      .select("*")
      .order("fecha", { ascending: true });

    if (clinicId) {
      query = query.eq("id_clinica", clinicId);
    }

    if (targetWorkerId) {
      query = query.eq("id_trabajador", targetWorkerId);
    }

    const { data, error } = await query;

    if (error) {
      console.error("[Citas API] Error obteniendo citas:", error);
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    const rawCitas = data || [];

    // Auto-completar citas pasadas que no fueron canceladas ni marcadas como No Show
    try {
      const nowMadrid = DateTime.now().setZone("Europe/Madrid");
      const pastToComplete = rawCitas.filter((c: any) => {
        const rawStatus = (c.estado || "").toLowerCase().trim();
        if (rawStatus === "cancelada" || rawStatus === "no show" || rawStatus === "completada") {
          return false;
        }
        if (!c.fecha) return false;
        const end = c.fecha_fin
          ? DateTime.fromISO(c.fecha_fin, { zone: "Europe/Madrid" })
          : DateTime.fromISO(c.fecha, { zone: "Europe/Madrid" }).plus({ minutes: 30 });
        return end.isValid && end < nowMadrid;
      });

      if (pastToComplete.length > 0) {
        const idsToUpdate = pastToComplete.map((c: any) => c.id_cita);
        await supabase
          .from("citas_generadas_v2")
          .update({ estado: "Completada" })
          .in("id_cita", idsToUpdate);

        rawCitas.forEach((c: any) => {
          if (idsToUpdate.includes(c.id_cita)) {
            c.estado = "Completada";
          }
        });
      }
    } catch (e) {
      console.error("[Citas API] Error auto-completando citas pasadas:", e);
    }

    // 3. Enriquecer cada cita con metadata del doctor
    const citas = rawCitas.map((c: any) => {
      const worker = workerMap.get(c.id_trabajador);
      const doctorName = worker?.displayName || mapWorkerIdToDoctorName(c.id_trabajador);
      const palette = worker?.palette || getDoctorPalette(c.id_trabajador || 1);

      return {
        ...c,
        id_trabajador: c.id_trabajador || 1,
        doctor: doctorName,
        doctor_name: doctorName,
        doctor_especialidad: worker?.especialidad || "Odontología General",
        doctor_palette: palette,
      };
    });

    return NextResponse.json({ success: true, citas, doctores });
  } catch (error: any) {
    console.error("[Citas API] Excepción en GET:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

// POST: Crear, modificar o cambiar estado de citas con notificación WhatsApp y Google Calendar
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      action = "create", // 'create' | 'update' | 'status_change' | 'cancel'
      id_cita,
      pacienteNombre,
      telefono,
      fecha,
      hora,
      tipo = "Consulta General",
      estado,
      notas = "",
      duracion = 60,
      doctor,
      id_trabajador,
      clinicId = 1,
      clinicName = "Clínica ClinicNova"
    } = body;

    const initialEstado = estado || (action === "create" ? "Confirmada" : "Pendiente");

    // Obtener configuración oficial de la clínica
    const clinic = await getClinicByPhoneOrId(clinicId || 1);
    const resolvedClinicName = clinic.nombre_clinica || clinicName || "Clínica ClinicNova";

    // Obtener cita previa si se trata de actualización o cambio de estado
    let previousRecord: any = null;
    if (id_cita) {
      const { data: prevData } = await supabase
        .from("citas_generadas_v2")
        .select("*")
        .eq("id_cita", parseInt(id_cita))
        .maybeSingle();
      previousRecord = prevData;
    }

    const targetName = pacienteNombre || previousRecord?.nombre_cliente || "Paciente";
    const targetPhone = telefono || previousRecord?.telefono || "";
    const cleanPhone = targetPhone ? targetPhone.replace(/\D/g, "") : "";
    const normalizedPhone = normalizePhoneNumber(targetPhone);
    const targetType = tipo || previousRecord?.motivo || "Consulta General";

    // Resolver doctor y especialista dinámicamente
    const workerId = id_trabajador
      ? Number(id_trabajador)
      : (doctor ? mapDoctorToWorkerId(doctor) : (previousRecord?.id_trabajador || 1));

    let resolvedDoctorName = doctor;
    if (!resolvedDoctorName && workerId) {
      try {
        const { data: wData } = await supabase
          .from("trabajadores_v2")
          .select("nombre")
          .eq("id_trabajador", workerId)
          .maybeSingle();
        if (wData?.nombre) {
          const nm = wData.nombre.trim();
          resolvedDoctorName = nm.startsWith("Dr") || nm.startsWith("Dra") || nm.startsWith("👨‍⚕️") || nm.startsWith("👩‍⚕️")
            ? nm
            : `Dr. ${nm}`;
        }
      } catch (err) {
        console.warn("[Citas API] Error consultando nombre de doctor:", err);
      }
    }
    if (!resolvedDoctorName) {
      resolvedDoctorName = mapWorkerIdToDoctorName(workerId);
    }

    const doctorChanged = Boolean(
      previousRecord &&
      previousRecord.id_trabajador &&
      Number(previousRecord.id_trabajador) !== Number(workerId)
    );

    // Duración real en minutos seleccionada por el usuario
    const durationMinutes = Number(duracion) > 0 ? Number(duracion) : 30;

    // Procesar fecha y hora con duración exacta
    const dateToParse = fecha || (previousRecord?.fecha ? previousRecord.fecha.split("T")[0] : undefined);
    const timeToParse = hora || (previousRecord?.fecha && previousRecord.fecha.includes("T") ? previousRecord.fecha.split("T")[1].slice(0, 5) : undefined);
    const dtInfo = parseSafeDateTime(dateToParse, timeToParse, durationMinutes);

    let clienteId = previousRecord?.id_cliente || 1;
    if (cleanPhone) {
      try {
        const id = await getOrCreateCliente(cleanPhone, targetName, clinic.id_clinica || clinicId);
        if (id) clienteId = id;
      } catch (err) {
        console.warn("[Citas API] Error en getOrCreateCliente:", err);
      }
    }

    let savedRecord: any = null;

    if (action === "create") {
      // 1. Guardar en Base de Datos con duración y doctor real
      const { data, error } = await supabase
        .from("citas_generadas_v2")
        .insert({
          id_clinica: clinic.id_clinica || clinicId,
          id_cliente: clienteId,
          id_trabajador: workerId,
          telefono: cleanPhone,
          nombre_cliente: targetName,
          motivo: targetType,
          estado: initialEstado,
          notas: notas,
          fecha: dtInfo.isoStart,
          fecha_fin: dtInfo.isoEnd,
          recordatorio_enviado: false,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .select("*")
        .single();

      if (error) {
        console.error("[Citas API] Error insertando cita:", error);
        throw error;
      }
      savedRecord = data;

      // 2. Sincronizar con Google Calendar bloqueando todo el intervalo de la duración (ej. 60 min)
      try {
        const calId = await createCalendarAppointment({
          patientName: targetName,
          patientPhone: cleanPhone,
          startIso: dtInfo.gcalStart,
          endIso: dtInfo.gcalEnd,
          notes: `Cita agendada desde Panel: ${targetType}. Especialista: ${resolvedDoctorName}. Notas: ${notas}`,
        });

        if (calId && savedRecord?.id_cita) {
          await supabase
            .from("citas_generadas_v2")
            .update({ id_googlecalendar: calId })
            .eq("id_cita", savedRecord.id_cita);
        }
      } catch (calErr) {
        console.warn("[Citas API] Error en Google Calendar:", calErr);
      }

      // Invalida inmediatamente la caché de slots de la fecha
      clearSlotsCache(dtInfo.dateOnly);

    } else if (action === "update" && id_cita) {
      const { data, error } = await supabase
        .from("citas_generadas_v2")
        .update({
          id_cliente: clienteId,
          id_trabajador: workerId,
          telefono: cleanPhone,
          nombre_cliente: targetName,
          motivo: targetType,
          estado: estado,
          notas: notas,
          fecha: dtInfo.isoStart,
          fecha_fin: dtInfo.isoEnd,
          updated_at: new Date().toISOString()
        })
        .eq("id_cita", parseInt(id_cita))
        .select("*")
        .single();

      if (error) throw error;
      savedRecord = data;

      // Actualizar Google Calendar con la nueva duración y especialista
      try {
        const calSummary = `🩺 Cita Dental - ${targetName} (${resolvedDoctorName})`;
        const calDescription = `Paciente: ${targetName}\nTeléfono WhatsApp: ${cleanPhone}\nDoctor / Especialista: ${resolvedDoctorName}\nMotivo: ${targetType}\nNotas: ${notas}`;

        if (savedRecord?.id_googlecalendar) {
          await updateCalendarAppointment(
            savedRecord.id_googlecalendar,
            dtInfo.gcalStart,
            dtInfo.gcalEnd,
            undefined,
            { summary: calSummary, description: calDescription }
          );
        } else {
          const calId = await createCalendarAppointment({
            patientName: targetName,
            patientPhone: cleanPhone,
            startIso: dtInfo.gcalStart,
            endIso: dtInfo.gcalEnd,
            notes: `Cita actualizada desde Panel: ${targetType}. Especialista: ${resolvedDoctorName}. Notas: ${notas}`,
          });
          if (calId) {
            await supabase.from("citas_generadas_v2").update({ id_googlecalendar: calId }).eq("id_cita", savedRecord.id_cita);
          }
        }
      } catch (calErr) {
        console.warn("[Citas API] Error actualizando Google Calendar:", calErr);
      }

      clearSlotsCache(dtInfo.dateOnly);

    } else if ((action === "status_change" || action === "cancel") && id_cita) {
      const newStatus = action === "cancel" ? "Cancelada" : estado;
      const { data, error } = await supabase
        .from("citas_generadas_v2")
        .update({
          estado: newStatus,
          updated_at: new Date().toISOString()
        })
        .eq("id_cita", parseInt(id_cita))
        .select("*")
        .single();

      if (error) throw error;
      savedRecord = data;

      clearSlotsCache(dtInfo.dateOnly);

      // ⭐ Booster Automático de Reseñas de Google (+2h post cita completada)
      if (newStatus === "Completada" && normalizedPhone) {
        try {
          const prevNotes = savedRecord?.notas || previousRecord?.notas || "";
          if (!prevNotes.includes("[google_review_sent]")) {
            const reviewLink = clinic.maps || "https://g.page/r/review";
            const reviewMsg = `¡Hola ${targetName}! 🌟\n\nEsperamos que tu consulta de hoy con ${resolvedDoctorName} en ${resolvedClinicName} haya ido genial.\n\n¿Nos dejarías tu opinión y una valoración de 5 estrellas en Google? Nos ayuda muchísimo a que más familias confíen en nuestra clínica:\n\n👉 ${reviewLink}\n\n¡Muchísimas gracias y que tengas un excelente día! 😊`;

            await sendTextMessage(normalizedPhone, reviewMsg);

            await supabase
              .from("citas_generadas_v2")
              .update({
                notas: `${prevNotes} [google_review_sent]`.trim(),
                updated_at: new Date().toISOString(),
              })
              .eq("id_cita", parseInt(id_cita));
          }
        } catch (revErr) {
          console.warn("[Citas API] Error enviando Google Reviews Booster:", revErr);
        }
      }

      // Si se cancela, eliminar de Google Calendar y disparar el Motor Anti-Huecos
      if (newStatus === "Cancelada") {
        try {
          await deleteCalendarAppointment(
            savedRecord?.id_googlecalendar || previousRecord?.id_googlecalendar,
            savedRecord?.fecha || previousRecord?.fecha,
            cleanPhone
          );
        } catch (calErr) {
          console.warn("[Citas API] Error eliminando de Google Calendar:", calErr);
        }

        // ⚡ Motor Anti-Huecos de Citas Canceladas (Slot Recovery Engine)
        const cancelDate = (savedRecord?.fecha || previousRecord?.fecha || "").split("T")[0];
        const cancelTime = (savedRecord?.fecha || previousRecord?.fecha || "").includes("T")
          ? (savedRecord?.fecha || previousRecord?.fecha).split("T")[1].slice(0, 5)
          : "10:00";

        try {
          await triggerSlotRecovery({
            cancelledAppointmentId: id_cita,
            date: cancelDate,
            time: cancelTime,
            workerId: savedRecord?.id_trabajador || previousRecord?.id_trabajador || 1,
            clinicId: savedRecord?.id_clinica || previousRecord?.id_clinica || clinic.id_clinica || 1,
            clinicName: resolvedClinicName,
            targetPhoneId: clinic.phone_number_id,
            cancelledPatientPhone: cleanPhone || targetPhone,
          });
        } catch (err) {
          console.error("[Citas API] Error disparando Slot Recovery:", err);
        }
      }
    }

    // 3. Enviar Notificación WhatsApp si hay teléfono
    let whatsappSent = false;
    let whatsappResponse: any = null;
    let messageText = "";

    const finalStatus = action === "cancel" ? "Cancelada" : (savedRecord?.estado || initialEstado);

    if (normalizedPhone) {
      const appointmentId = savedRecord?.id_cita || id_cita || undefined;

      const calLinks = getCalendarIntegrationLinks({
        id: appointmentId,
        title: `Cita Dental en ${resolvedClinicName} - ${resolvedDoctorName}`,
        description: `Cita para ${targetName}.\nEspecialista: ${resolvedDoctorName}.\nMotivo: ${targetType}.\nClínica: ${resolvedClinicName}`,
        location: resolvedClinicName,
        startIso: dtInfo.gcalStart,
        endIso: dtInfo.gcalEnd,
      });

      if (action === "cancel" || finalStatus === "Cancelada") {
        // CITA CANCELADA
        // 1. PRIORIDAD 1: Plantilla Oficial Meta aprobada (cancelacion_cita)
        try {
          whatsappResponse = await sendOfficialCancellationTemplate({
            to: normalizedPhone,
            patientName: targetName,
            date: dtInfo.displayDate,
            time: `${dtInfo.displayTime} h`,
            clinicName: resolvedClinicName,
            phoneNumberId: clinic.phone_number_id,
          });
        } catch (tplErr) {
          console.warn("[Citas API] Error enviando plantilla oficial cancelacion_cita:", tplErr);
        }

        // 2. Fallback interactivo o texto si la plantilla fallase
        if (!whatsappResponse || whatsappResponse.error) {
          messageText =
            `❌ *¡Cita cancelada correctamente en ${resolvedClinicName}!* \n\n` +
            `• 👤 *Paciente:* ${targetName}\n` +
            `• 📅 *Fecha:* ${dtInfo.displayDate}\n` +
            `• ⏰ *Hora:* ${dtInfo.displayTime} h\n\n` +
            `Si deseas reagendarla para otro día o consultar nuevos huecos disponibles con nuestros doctores, solo dinos qué fecha te viene bien por este chat o pulsa en *"Reservar Cita"*. ¡Un saludo cordial!`;

          try {
            whatsappResponse = await sendInteractiveButtons(
              normalizedPhone,
              messageText,
              [{ id: "btn_agendar", title: "Reservar Cita" }],
              undefined,
              undefined,
              clinic.phone_number_id
            );
          } catch (btnErr) {
            console.warn("[Citas API] Fallback interactivo cancel:", btnErr);
          }
        }

        if (!whatsappResponse || whatsappResponse.error) {
          whatsappResponse = await sendTextMessage(normalizedPhone, messageText, clinic.phone_number_id);
        }

        // 3. Enviar botón oficial del Portal del Paciente [📅 Abrir Portal] para nueva reserva inmediata
        try {
          await sendPatientPortalInvitation({
            to: normalizedPhone,
            clinic: { ...clinic, id_clinica: clinic.id_clinica || clinicId, nombre_clinica: resolvedClinicName },
            patientName: targetName,
            phoneNumberId: clinic.phone_number_id,
            mode: "booking",
          });
        } catch (portalErr) {
          console.warn("[Citas API] Error enviando portal invitation tras cancel:", portalErr);
        }

      } else if (action === "update") {
        // CITA MODIFICADA
        // 1. PRIORIDAD 1: Plantilla Oficial Meta aprobada (modificacion_cita)
        try {
          whatsappResponse = await sendOfficialModificationTemplate({
            to: normalizedPhone,
            patientName: targetName,
            clinicName: resolvedClinicName,
            date: dtInfo.displayDate,
            time: `${dtInfo.displayTime} h`,
            service: `${targetType} (${resolvedDoctorName})`,
            phoneNumberId: clinic.phone_number_id,
          });
        } catch (tplErr) {
          console.warn("[Citas API] Error enviando plantilla oficial modificacion_cita:", tplErr);
        }

        // 2. Fallback interactivo o texto si la plantilla fallase
        if (!whatsappResponse || whatsappResponse.error) {
          if (doctorChanged) {
            messageText =
              `🔄 *¡Especialista asignado a tu cita! — ${resolvedClinicName}* \n\n` +
              `Estimado/a *${targetName}*,\n\n` +
              `Te informamos que tu cita ha sido asignada con el especialista *${resolvedDoctorName}*:\n\n` +
              `• 📅 *Fecha:* ${dtInfo.displayDate}\n` +
              `• ⏰ *Hora:* ${dtInfo.displayTime} h\n` +
              `• 👨‍⚕️ *Especialista:* ${resolvedDoctorName}\n` +
              `• 📝 *Motivo:* ${targetType}\n` +
              `• 📍 *Ubicación:* ${resolvedClinicName}\n\n` +
              `${calLinks.whatsAppSnippet}\n\n` +
              `Si necesitas realizar cualquier cambio sobre tu cita, pulsa en *"Gestionar cita"*. ¡Hasta pronto! 🦷`;
          } else {
            messageText =
              `🔄 *¡Cita modificada con éxito en ${resolvedClinicName}!* \n\n` +
              `• 👤 *Paciente:* ${targetName}\n` +
              `• 📅 *Nueva Fecha:* ${dtInfo.displayDate}\n` +
              `• ⏰ *Nueva Hora:* ${dtInfo.displayTime} h\n` +
              `• 👨‍⚕️ *Doctor:* ${resolvedDoctorName}\n` +
              `• 📝 *Motivo:* ${targetType}\n\n` +
              `📍 *Ubicación:* ${resolvedClinicName}\n\n` +
              `${calLinks.whatsAppSnippet}\n\n` +
              `Si necesitas hacer otro cambio, pulsa en *"Gestionar cita"*. ¡Hasta pronto! 🦷`;
          }

          try {
            whatsappResponse = await sendInteractiveButtons(
              normalizedPhone,
              messageText,
              [{ id: "btn_gestionar", title: "Acceder a mi portal" }],
              undefined,
              undefined,
              clinic.phone_number_id
            );
          } catch (btnErr) {
            console.warn("[Citas API] Fallback interactivo update:", btnErr);
          }
        }

        if (!whatsappResponse || whatsappResponse.error) {
          whatsappResponse = await sendTextMessage(normalizedPhone, messageText, clinic.phone_number_id);
        }

        // 3. Enviar botón oficial del Portal del Paciente actualizado [🔄 Mis Citas]
        try {
          await sendPatientPortalInvitation({
            to: normalizedPhone,
            clinic: { ...clinic, id_clinica: clinic.id_clinica || clinicId, nombre_clinica: resolvedClinicName },
            patientName: targetName,
            phoneNumberId: clinic.phone_number_id,
            mode: "manage",
          });
        } catch (portalErr) {
          console.warn("[Citas API] Error enviando portal invitation tras update:", portalErr);
        }

      } else if (action === "create" || (action === "status_change" && finalStatus === "Confirmada")) {
        // CITA CONFIRMADA
        // 1. PRIORIDAD 1: Plantilla Oficial Meta aprobada (confirmacion_cita)
        try {
          whatsappResponse = await sendOfficialConfirmationTemplate({
            to: normalizedPhone,
            patientName: targetName,
            clinicName: resolvedClinicName,
            date: dtInfo.displayDate,
            time: `${dtInfo.displayTime} h`,
            service: `${targetType} (${resolvedDoctorName})`,
            phoneNumberId: clinic.phone_number_id,
          });
        } catch (tplErr) {
          console.warn("[Citas API] Error enviando plantilla oficial confirmacion_cita:", tplErr);
        }

        // 2. Fallback interactivo o texto si la plantilla fallase
        if (!whatsappResponse || whatsappResponse.error) {
          messageText =
            `🎉 *¡Cita confirmada con éxito en ${resolvedClinicName}!* \n\n` +
            `• 👤 *Paciente:* ${targetName}\n` +
            `• 📅 *Fecha:* ${dtInfo.displayDate}\n` +
            `• ⏰ *Hora:* ${dtInfo.displayTime} h\n` +
            `• 👨‍⚕️ *Doctor:* ${resolvedDoctorName}\n` +
            `• 📝 *Motivo:* ${targetType}\n\n` +
            `📍 *Ubicación:* ${resolvedClinicName}\n\n` +
            `${calLinks.whatsAppSnippet}\n\n` +
            `Si necesitas anular o modificar tu cita, puedes hacerlo en cualquier momento pulsando en *"Gestionar cita"*. ¡Te esperamos! 🦷`;

          try {
            whatsappResponse = await sendInteractiveButtons(
              normalizedPhone,
              messageText,
              [{ id: "btn_gestionar", title: "Acceder a mi portal" }],
              undefined,
              undefined,
              clinic.phone_number_id
            );
          } catch (btnErr) {
            console.warn("[Citas API] Fallback interactivo create:", btnErr);
          }
        }

        if (!whatsappResponse || whatsappResponse.error) {
          whatsappResponse = await sendTextMessage(normalizedPhone, messageText, clinic.phone_number_id);
        }

        // 3. Enviar botón oficial del Portal del Paciente para que tenga acceso permanente a su cita en 1 tap [🔄 Mis Citas]
        try {
          await sendPatientPortalInvitation({
            to: normalizedPhone,
            clinic: { ...clinic, id_clinica: clinic.id_clinica || clinicId, nombre_clinica: resolvedClinicName },
            patientName: targetName,
            phoneNumberId: clinic.phone_number_id,
            mode: "manage",
          });
        } catch (portalErr) {
          console.warn("[Citas API] Error enviando portal invitation tras create:", portalErr);
        }

      } else if (finalStatus === "Pendiente") {
        // CITA PENDIENTE: El paciente recibe la plantilla oficial 48h con botones de confirmación/modificación/cancelación
        const apptKey = String(appointmentId || Date.now());

        // 1. Guardar la cita en la sesión del paciente para que el bot la asocie si responde
        try {
          await updateSession({
            patientPhone: normalizedPhone,
            patientName: targetName,
            selectedAppointmentId: apptKey,
            selectedCalendarEventId: savedRecord?.id_googlecalendar || previousRecord?.id_googlecalendar,
          });
        } catch (sessErr) {
          console.warn("[Citas API] Error actualizando sesión de paciente para cita pendiente:", sessErr);
        }

        // 2. PRIORIDAD 1: Plantilla Oficial Meta aprobada (confirmacion_cita_48h)
        try {
          whatsappResponse = await sendOfficialConfirmation48hTemplate({
            to: normalizedPhone,
            patientName: targetName,
            clinicName: resolvedClinicName,
            date: dtInfo.displayDate,
            time: `${dtInfo.displayTime} h`,
            doctor: resolvedDoctorName,
            phoneNumberId: clinic.phone_number_id,
          });
        } catch (tplErr) {
          console.warn("[Citas API] Error enviando plantilla confirmacion_cita_48h:", tplErr);
        }

        // 3. Fallback a botones interactivos si la plantilla oficial falló
        if (!whatsappResponse || whatsappResponse.error) {
          messageText =
            `✨ *Confirmación de Cita — ${resolvedClinicName}*\n\n` +
            `Estimado/a *${targetName}*,\n\n` +
            `Le hemos reservado una cita en nuestra clínica y le agradeceríamos que confirme su asistencia:\n\n` +
            `• 📅 *Fecha:* ${dtInfo.displayDate}\n` +
            `• ⏰ *Hora:* ${dtInfo.displayTime} h\n` +
            `• 👨‍⚕️ *Doctor:* ${resolvedDoctorName}\n` +
            `• 📝 *Consulta:* ${targetType}\n` +
            `• 📍 *Centro:* ${resolvedClinicName}\n\n` +
            `Por favor, seleccione una opción abajo para confirmar su asistencia o liberar su turno:`;

          try {
            whatsappResponse = await sendInteractiveButtons(
              normalizedPhone,
              messageText,
              [
                { id: `btn_confirmar_${apptKey}`, title: "✅ Confirmar" },
                { id: `btn_cancelar_${apptKey}`, title: "❌ No podré ir" },
              ],
              `Cita en ${resolvedClinicName}`,
              `${resolvedClinicName} · Cuidado Dental`,
              clinic.phone_number_id
            );
          } catch (btnErr) {
            console.warn("[Citas API] Fallback interactivo cita pendiente:", btnErr);
          }
        }

        // 4. Fallback a texto simple
        if (!whatsappResponse || whatsappResponse.error) {
          whatsappResponse = await sendTextMessage(normalizedPhone, messageText, clinic.phone_number_id);
        }
      }

      whatsappSent = !!(whatsappResponse && (whatsappResponse.messages || whatsappResponse.id) && !whatsappResponse.error);
    }

    return NextResponse.json({
      success: true,
      cita: savedRecord,
      whatsappSent,
      normalizedPhone,
      messageSent: messageText
    });

  } catch (error: any) {
    console.error("[Citas API] ❌ Error procesando cita:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Error al procesar la cita" },
      { status: 500 }
    );
  }
}
