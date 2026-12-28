import { limitarPorIp } from "@/lib/rate-limit";
import { NextRequest, NextResponse } from "next/server";
import {
  supabase,
  getOrCreateCliente,
  getCalendarForWorker,
  resolverTrabajador,
  buscarClinica,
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
  sendSmartAppointmentConfirmation,
  sendAppointmentConfirmationCtaMessage,
  sendAppointmentModificationCtaMessage,
  sendAppointmentCancellationCtaMessage,
} from "@/lib/whatsapp";
import {
  createCalendarAppointment,
  updateCalendarAppointment,
  deleteCalendarAppointment,
  clearSlotsCache,
} from "@/lib/google-calendar";
import {
  actividadAdelantos,
  esHuecoSistema,
  triggerSlotRecovery,
  triggerSlotRecoveryFromVacatedSlot,
} from "@/lib/slot-recovery";
import { getCalendarIntegrationLinks } from "@/lib/calendar-links";
import { DateTime } from "luxon";
import { getDoctorPalette } from "@/lib/doctor-palette";
import { sendAppointmentConfirmationRequest } from "@/lib/bot-engine";
import { urlPortal, accesoPortalDesdePeticion, mismoTelefono } from "@/lib/enlaces-firmados";
import { requireClinicUser, authErrorResponse, AuthError } from "@/lib/server-auth";
import { reservaHaceDeRecordatorio, notasConRecordatorioEnviado } from "@/lib/recordatorios-cita";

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

function formatSpanishDateLong(isoDateOrString: string): string {
  try {
    const clean = isoDateOrString.includes("T") ? isoDateOrString.split("T")[0] : isoDateOrString;
    const dt = DateTime.fromISO(clean, { zone: "Europe/Madrid" });
    if (dt.isValid) {
      const formatted = dt.setLocale("es").toFormat("EEEE, d 'de' MMMM 'de' yyyy");
      return formatted.charAt(0).toUpperCase() + formatted.slice(1);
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
    // Desfase real de Madrid ese día (+01:00 en invierno, +02:00 en verano); antes iba fijo en +02:00
    gcalStart: dt.toISO({ suppressMilliseconds: true }) || `${cleanDate}T${cleanTime}:00`,
    gcalEnd: endDt.toISO({ suppressMilliseconds: true }) || `${cleanDate}T${cleanTime}:00`,
    displayDate: formatSpanishDate(cleanDate),
    displayDateLong: formatSpanishDateLong(cleanDate),
    displayTime: cleanTime
  };
}

// GET: Cargar citas y doctores para el panel de administración
export async function GET(request: NextRequest) {
  try {
    // La agenda completa solo la ve el personal de la clínica con sesión iniciada
    const user = await requireClinicUser(request);
    const { searchParams } = new URL(request.url);
    const workerIdParam = searchParams.get("workerId") || searchParams.get("id_trabajador");
    const clinicId = Number(user.clinicId);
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

    const rawCitas = (data || []).filter((c: any) => !esHuecoSistema(c.notas));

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

    const adelantos = await actividadAdelantos(clinicId).catch(() => ({
      motivo: "No se ha podido comprobar el servicio", filas: [], zona: "Europe/Madrid",
    }));
    return NextResponse.json(
      { success: true, citas, doctores, adelantos },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (error: any) {
    if (error instanceof AuthError) return authErrorResponse(error);
    console.error("[Citas API] Excepción en GET:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

// POST: Crear, modificar o cambiar estado de citas con notificación WhatsApp y Google Calendar
/** Campos que puede mandar el paciente al reservar (desde el portal o la web pública). */
function camposReserva(raw: Record<string, any>) {
  return {
    pacienteNombre: typeof raw.pacienteNombre === "string" ? raw.pacienteNombre.slice(0, 120) : undefined,
    fecha: raw.fecha,
    hora: raw.hora,
    tipo: typeof raw.tipo === "string" ? raw.tipo.slice(0, 120) : undefined,
    duracion: raw.duracion,
    doctor: raw.doctor,
    id_trabajador: raw.id_trabajador,
    clinicName: raw.clinicName,
  };
}

function minutosEntre(inicio?: string | null, fin?: string | null): number | undefined {
  if (!inicio || !fin) return undefined;
  const m = Math.round((new Date(fin).getTime() - new Date(inicio).getTime()) / 60000);
  return m > 0 && m <= 480 ? m : undefined;
}

export async function POST(request: NextRequest) {
  try {
    const rawBody = (await request.json().catch(() => ({}))) as Record<string, any>;
    const accionPedida = String(rawBody.action || "create");

    // ------------------------------------------------------------------------
    // Quién hace la petición:
    //  · Panel de la clínica (sesión iniciada): cualquier acción, solo en su clínica.
    //  · Portal del paciente (enlace secreto x-portal-token): reservar, cambiar fecha o
    //    anular SUS citas en esa clínica.
    //  · Web pública sin enlace: solo reservar, y la cita queda «Pendiente» hasta que el
    //    paciente la confirme por WhatsApp (así nadie puede reservar a nombre de otro).
    // ------------------------------------------------------------------------
    let body: Record<string, any>;
    const portal = accesoPortalDesdePeticion(request);

    if (request.headers.get("authorization")) {
      const user = await requireClinicUser(request);
      body = { ...rawBody, clinicId: user.clinicId };
      if (rawBody.id_cita) {
        const { data: cita } = await supabase.from("citas_generadas_v2").select("id_clinica").eq("id_cita", Number(rawBody.id_cita)).maybeSingle();
        if (!cita || Number(cita.id_clinica) !== Number(user.clinicId)) {
          return NextResponse.json({ success: false, error: "Cita no encontrada en esta clínica." }, { status: 404 });
        }
      }
    } else if (portal) {
      const limitadoPortal = await limitarPorIp(request, "portal-gestion", 20, 600);
      if (limitadoPortal) return limitadoPortal as NextResponse;
      if (accionPedida === "create") {
        body = { ...camposReserva(rawBody), action: "create", clinicId: portal.clinicId, telefono: portal.telefono, estado: "Confirmada", notas: "" };
      } else if (accionPedida === "update" || accionPedida === "cancel") {
        const idCita = Number(rawBody.id_cita);
        const { data: cita } = await supabase.from("citas_generadas_v2").select("*").eq("id_cita", idCita).maybeSingle();
        if (!cita || Number(cita.id_clinica) !== portal.clinicId || !mismoTelefono(cita.telefono, portal.telefono)) {
          return NextResponse.json({ success: false, error: "No hemos encontrado esta cita." }, { status: 404 });
        }
        const inicio = cita.fecha ? DateTime.fromISO(cita.fecha) : null;
        if (accionPedida === "cancel" && inicio?.isValid && inicio < DateTime.now().plus({ hours: 4 })) {
          return NextResponse.json({ success: false, error: "No se puede anular con menos de 4 horas de antelación. Llama a la clínica." }, { status: 409 });
        }
        body = accionPedida === "cancel"
          ? { action: "cancel", id_cita: idCita, clinicId: portal.clinicId }
          : {
              action: "update",
              id_cita: idCita,
              clinicId: portal.clinicId,
              fecha: rawBody.fecha,
              hora: rawBody.hora,
              // Se conservan los datos de la cita: el paciente solo cambia el día y la hora
              tipo: cita.motivo || undefined,
              notas: cita.notas || "",
              estado: cita.estado || undefined,
              id_trabajador: cita.id_trabajador || undefined,
              duracion: minutosEntre(cita.fecha, cita.fecha_fin),
            };
      } else {
        return NextResponse.json({ success: false, error: "Acción no permitida desde el portal." }, { status: 403 });
      }
    } else {
      if (accionPedida !== "create") {
        return NextResponse.json({ success: false, error: "Inicia sesión para gestionar citas." }, { status: 401 });
      }
      // Reservas desde la web pública: cada una envía un WhatsApp, así que se limitan por IP
      const limitado = await limitarPorIp(request, "reserva-publica", 5, 600);
      if (limitado) return limitado as NextResponse;
      const telefonoPublico = String(rawBody.telefono || "").replace(/\D/g, "");
      if (telefonoPublico.length < 9) {
        return NextResponse.json({ success: false, error: "Escribe un teléfono válido." }, { status: 400 });
      }
      const clinicaPublica = await buscarClinica(Number(rawBody.clinicId) || null);
      if (!clinicaPublica) {
        return NextResponse.json({ success: false, error: "Este enlace de reserva no es válido. Pide uno nuevo a la clínica." }, { status: 400 });
      }
      body = { ...camposReserva(rawBody), action: "create", clinicId: clinicaPublica.id_clinica, telefono: rawBody.telefono, estado: "Pendiente", notas: "" };
    }
    // Al cancelar desde edición conservamos el intervalo y titular originales.
    if (body.id_cita && (body.action === "cancel" ||
        (["update", "status_change"].includes(body.action) && body.estado === "Cancelada"))) {
      body = { action: "cancel", id_cita: body.id_cita, clinicId: body.clinicId };
    }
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
      clinicId,
      clinicName = "Clínica"
    } = body;

    const initialEstado = estado || (action === "create" ? "Confirmada" : "Pendiente");

    // Obtener cita previa primero para garantizar que identificamos la clínica correcta
    let previousRecord: any = null;
    if (id_cita) {
      const { data: prevData } = await supabase
        .from("citas_generadas_v2")
        .select("*")
        .eq("id_cita", parseInt(id_cita))
        .maybeSingle();
      previousRecord = prevData;
    }

    const resolvedClinicId = Number(previousRecord?.id_clinica || clinicId);
    if (!resolvedClinicId) {
      return NextResponse.json({ success: false, error: "Falta la clínica de la cita." }, { status: 400 });
    }

    // Obtener configuración oficial de la clínica correspondiente
    const clinicaEncontrada = await buscarClinica(resolvedClinicId);
    if (!clinicaEncontrada) {
      return NextResponse.json({ success: false, error: "Clínica no encontrada." }, { status: 404 });
    }
    const clinic = clinicaEncontrada;
    const resolvedClinicName = clinic.nombre_clinica || clinicName;

    const targetName = pacienteNombre || previousRecord?.nombre_cliente || "Paciente";
    const targetPhone = telefono || previousRecord?.telefono || "";
    const cleanPhone = targetPhone ? targetPhone.replace(/\D/g, "") : "";
    const normalizedPhone = normalizePhoneNumber(targetPhone);
    const targetType = tipo || previousRecord?.motivo || "Consulta General";

    // Resolver doctor y especialista dinámicamente
    // Siempre un especialista de esta clínica (un id de otra clínica no se acepta)
    const workerId = (await resolverTrabajador(resolvedClinicId, id_trabajador || doctor || previousRecord?.id_trabajador)) ?? 1;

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
    const anterior = previousRecord?.fecha ? DateTime.fromISO(previousRecord.fecha, { zone: clinic.timezone || "Europe/Madrid" }) : null;
    const dateToParse = fecha || anterior?.toISODate() || undefined;
    const timeToParse = hora || anterior?.toFormat("HH:mm");
    const dtInfo = parseSafeDateTime(dateToParse, timeToParse, durationMinutes);

    let clienteId: number | null = previousRecord?.id_cliente ?? null;
    if (cleanPhone) {
      try {
        const id = await getOrCreateCliente(cleanPhone, targetName, clinic.id_clinica || clinicId);
        if (id) clienteId = id;
      } catch (err) {
        console.warn("[Citas API] Error en getOrCreateCliente:", err);
      }
    }

    let savedRecord: any = null;

    if (action === "create" && !clienteId) {
      return NextResponse.json({ success: false, error: "Falta el teléfono del paciente." }, { status: 400 });
    }

    const calendario = workerId ? await getCalendarForWorker(workerId, resolvedClinicId) || undefined : undefined;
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
          calendarId: calendario,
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
        const calSummary = `🩺 Cita - ${targetName} (${resolvedDoctorName})`;
        const calDescription = `Paciente: ${targetName}\nTeléfono WhatsApp: ${cleanPhone}\nDoctor / Especialista: ${resolvedDoctorName}\nMotivo: ${targetType}\nNotas: ${notas}`;

        if (savedRecord?.id_googlecalendar) {
          await updateCalendarAppointment(
            savedRecord.id_googlecalendar,
            dtInfo.gcalStart,
            dtInfo.gcalEnd,
            calendario,
            { summary: calSummary, description: calDescription }
          );
        } else {
          const calId = await createCalendarAppointment({
            calendarId: calendario,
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
      if (anterior?.isValid) {
        clearSlotsCache(anterior.toISODate() || undefined);
      }

      // Si la cita activa se movió liberando un hueco futuro, lanzar el Motor Anti-Huecos sobre el tramo liberado
      if (
        previousRecord?.fecha &&
        ["confirmada", "pendiente"].includes(String(previousRecord.estado || "").toLowerCase()) &&
        !["cancelada", "cancelled"].includes(String(estado || "Confirmada").toLowerCase())
      ) {
        await triggerSlotRecoveryFromVacatedSlot({
          clinicId: resolvedClinicId,
          workerId: Number(previousRecord.id_trabajador || workerId),
          previousStart: previousRecord.fecha,
          previousEnd: previousRecord.fecha_fin,
          newStart: dtInfo.isoStart,
          newEnd: dtInfo.isoEnd,
          newWorkerId: workerId,
          patientPhone: previousRecord.telefono || cleanPhone,
          patientName: previousRecord.nombre_cliente || targetName,
          motivo: previousRecord.motivo || targetType,
          clienteId: previousRecord.id_cliente || clienteId,
        });
      }

    } else if ((action === "status_change" || action === "cancel") && id_cita) {
      const newStatus = action === "cancel" ? "Cancelada" : estado;
      const cambio = supabase
        .from("citas_generadas_v2")
        .update({
          estado: newStatus,
          updated_at: new Date().toISOString()
        })
        .eq("id_cita", parseInt(id_cita))
        .eq("id_clinica", resolvedClinicId);
      if (newStatus === "Cancelada") {
        if (!previousRecord || !["confirmada", "pendiente"].includes(previousRecord.estado?.toLowerCase())) {
          return NextResponse.json({ success: false, error: "La cita ya no está activa." }, { status: 409 });
        }
        cambio.eq("estado", previousRecord.estado).eq("fecha", previousRecord.fecha);
      }
      const { data, error } = await cambio.select("*").maybeSingle();
      if (!error && !data) return NextResponse.json({ success: false, error: "La cita ha cambiado. Actualiza la agenda." }, { status: 409 });

      if (error) throw error;
      savedRecord = data;

      clearSlotsCache(dtInfo.dateOnly);

      // ⭐ Booster Automático de Reseñas de Google (+2h post cita completada)
      const clinicWaActiveForReview =
        clinic.activo !== false &&
        clinic.automation_enabled !== false &&
        clinic.whatsapp_connection_status !== "disconnected";

      if (newStatus === "Completada" && normalizedPhone && clinicWaActiveForReview) {
        try {
          const prevNotes = savedRecord?.notas || previousRecord?.notas || "";
          if (!prevNotes.includes("[google_review_sent]")) {
            const reviewLink = clinic.maps || "https://g.page/r/review";
            const reviewMsg = `¡Hola ${targetName}! 🌟\n\nEsperamos que tu consulta de hoy con ${resolvedDoctorName} en ${resolvedClinicName} haya ido genial.\n\n¿Nos dejarías tu opinión y una valoración de 5 estrellas en Google? Nos ayuda muchísimo a que más familias confíen en nuestra clínica:\n\n👉 ${reviewLink}\n\n¡Muchísimas gracias y que tengas un excelente día! 😊`;

            await sendTextMessage(normalizedPhone, reviewMsg, clinic.phone_number_id);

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
        clearSlotsCache();
        await deleteCalendarAppointment(savedRecord.id_googlecalendar, calendario);
        await triggerSlotRecovery({ cancelledAppointmentId: savedRecord.id_cita, clinicId: resolvedClinicId });
      }
    }

    // 3. Enviar Notificación WhatsApp si hay teléfono
    let whatsappSent = false;
    let whatsappResponse: any = null;
    let messageText = "";

    const finalStatus = action === "cancel" ? "Cancelada" : (savedRecord?.estado || initialEstado);
    const clinicWhatsappEnabled =
      clinic.activo !== false &&
      clinic.automation_enabled !== false &&
      clinic.whatsapp_connection_status !== "disconnected";

    if (normalizedPhone && clinicWhatsappEnabled) {
      const appointmentId = savedRecord?.id_cita || id_cita || undefined;

      const calLinks = getCalendarIntegrationLinks({
        id: appointmentId,
        title: `Cita en ${resolvedClinicName} - ${resolvedDoctorName}`,
        description: `Cita para ${targetName}.\nEspecialista: ${resolvedDoctorName}.\nMotivo: ${targetType}.\nClínica: ${resolvedClinicName}`,
        location: resolvedClinicName,
        startIso: dtInfo.gcalStart,
        endIso: dtInfo.gcalEnd,
      });

      if (action === "cancel" || finalStatus === "Cancelada") {
        // CITA CANCELADA: Un único mensaje interactivo con botón oficial [Acceder a mi portal]
        // 1. PRIORIDAD 1: Mensaje Interactivo oficial con botón CTA
        try {
          whatsappResponse = await sendAppointmentCancellationCtaMessage({
            to: normalizedPhone,
            clinic: { ...clinic, id_clinica: resolvedClinicId, nombre_clinica: resolvedClinicName },
            patientName: targetName,
            date: dtInfo.displayDateLong || dtInfo.displayDate,
            time: `${dtInfo.displayTime} h`,
            phoneNumberId: clinic.phone_number_id,
            customCtaTitle: "Acceder a mi portal",
          });
        } catch (ctaErr) {
          console.warn("[Citas API] Error enviando CTA cancelacion:", ctaErr);
        }

        // 2. PRIORIDAD 2: Fallback a Plantilla Oficial Meta aprobada (cancelacion_cita)
        if (!whatsappResponse || whatsappResponse.error) {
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
        }

        // 3. PRIORIDAD 3: Fallback texto directo si todo lo anterior fallase
        if (!whatsappResponse || whatsappResponse.error) {
          messageText =
            `❌ *¡Cita cancelada correctamente en ${resolvedClinicName}!* \n\n` +
            `• 👤 *Paciente:* ${targetName}\n` +
            `• 📅 *Fecha:* ${dtInfo.displayDateLong || dtInfo.displayDate}\n` +
            `• ⏰ *Hora:* ${dtInfo.displayTime} h\n\n` +
            `Si deseas reagendarla para otro día o consultar nuevos huecos disponibles con nuestros doctores, abre nuestro portal oficial: ${urlPortal(resolvedClinicId, cleanPhone)}`;

          whatsappResponse = await sendTextMessage(normalizedPhone, messageText, clinic.phone_number_id);
        }

      } else if (action === "update") {
        // CITA MODIFICADA: Un único mensaje interactivo con botón oficial [Acceder a mi portal]
        // 1. PRIORIDAD 1: Mensaje Interactivo oficial con botón CTA
        try {
          whatsappResponse = await sendAppointmentModificationCtaMessage({
            to: normalizedPhone,
            clinic: { ...clinic, id_clinica: resolvedClinicId, nombre_clinica: resolvedClinicName },
            patientName: targetName,
            date: dtInfo.displayDateLong || dtInfo.displayDate,
            time: `${dtInfo.displayTime} h`,
            doctor: resolvedDoctorName,
            treatment: targetType,
            phoneNumberId: clinic.phone_number_id,
            customCtaTitle: "Acceder a mi portal",
          });
        } catch (ctaErr) {
          console.warn("[Citas API] Error enviando CTA modificacion:", ctaErr);
        }

        // 2. PRIORIDAD 2: Fallback a Plantilla Oficial Meta aprobada (modificacion_cita)
        if (!whatsappResponse || whatsappResponse.error) {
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
        }

        // 3. PRIORIDAD 3: Fallback texto directo
        if (!whatsappResponse || whatsappResponse.error) {
          messageText =
            `🔄 *¡Cita modificada con éxito en ${resolvedClinicName}!* \n\n` +
            `• 👤 *Paciente:* ${targetName}\n` +
            `• 📅 *Nueva Fecha:* ${dtInfo.displayDateLong || dtInfo.displayDate}\n` +
            `• ⏰ *Nueva Hora:* ${dtInfo.displayTime} h\n` +
            `• 👨‍⚕️ *Doctor:* ${resolvedDoctorName}\n` +
            `• 📝 *Motivo:* ${targetType}\n\n` +
            `📍 *Ubicación:* ${resolvedClinicName}\n\n` +
            `Accede a tu portal oficial para gestionar tus consultas: ${urlPortal(resolvedClinicId, cleanPhone, { tab: "citas" })}`;

          whatsappResponse = await sendTextMessage(normalizedPhone, messageText, clinic.phone_number_id);
        }

      } else if (finalStatus === "Pendiente" && (action === "create" || action === "status_change")) {
        // CITA PENDIENTE: pedir al paciente que la confirme con botones
        // [✅ Confirmar] [📅 Cambiar fecha] [❌ No podré ir]
        try {
          whatsappResponse = await sendAppointmentConfirmationRequest(
            {
              id: appointmentId ? String(appointmentId) : undefined,
              id_clinica: resolvedClinicId,
              patient_phone: normalizedPhone,
              patient_name: targetName,
              doctor_name: resolvedDoctorName,
              reason: targetType,
              appointment_date: dtInfo.dateOnly,
              start_time: dtInfo.isoStart,
              end_time: dtInfo.isoEnd,
              google_calendar_event_id: savedRecord?.id_googlecalendar || previousRecord?.id_googlecalendar || undefined,
              status: "CONFIRMED",
            },
            "reserva"
          );
        } catch (reqErr) {
          console.warn("[Citas API] Error pidiendo confirmación de cita pendiente:", reqErr);
        }

      } else if (action === "create" || (action === "status_change" && finalStatus === "Confirmada")) {
        // CITA CREADA O CONFIRMADA (ENVÍO INTELIGENTE ZERO-DROP CON BOTÓN NATIVO):
        // 1. Si la ventana de 24h está abierta: envía la tarjeta interactiva oficial con botón [Acceder a mi portal]
        // 2. Si la ventana de 24h está cerrada: envía la plantilla oficial aprobada en Meta (confirmacion_cita_v2)
        //    que TAMBIÉN tiene el botón oficial [Acceder a mi portal] y abre en Webview sin salir a Safari.
        try {
          whatsappResponse = await sendSmartAppointmentConfirmation({
            to: normalizedPhone,
            clinic: { ...clinic, id_clinica: resolvedClinicId, nombre_clinica: resolvedClinicName },
            patientName: targetName,
            date: dtInfo.displayDateLong || dtInfo.displayDate,
            time: `${dtInfo.displayTime} h`,
            doctor: resolvedDoctorName,
            treatment: targetType,
            phoneNumberId: clinic.phone_number_id,
            clinicId: resolvedClinicId,
            customCtaTitle: "Acceder a mi portal",
          });
          console.log("[Citas API] ✅ Confirmación de cita enviada a:", normalizedPhone, whatsappResponse);
        } catch (smartErr) {
          console.warn("[Citas API] Error en envío inteligente de confirmación:", smartErr);
        }

        // 3. PRIORIDAD 3: Fallback texto directo
        if (!whatsappResponse || whatsappResponse.error) {
          messageText =
            `🎉 *¡Cita confirmada con éxito en ${resolvedClinicName}!* \n\n` +
            `• 👤 *Paciente:* ${targetName}\n` +
            `• 📅 *Fecha:* ${dtInfo.displayDateLong || dtInfo.displayDate}\n` +
            `• ⏰ *Hora:* ${dtInfo.displayTime} h\n` +
            `• 👨‍⚕️ *Doctor:* ${resolvedDoctorName}\n` +
            `• 📝 *Motivo:* ${targetType}\n\n` +
            `📍 *Ubicación:* ${resolvedClinicName}\n\n` +
            `Accede a tu portal oficial para gestionar tus consultas: ${urlPortal(resolvedClinicId, cleanPhone, { tab: "citas" })}`;

          whatsappResponse = await sendTextMessage(normalizedPhone, messageText, clinic.phone_number_id);
        }

      }

      whatsappSent = !!(whatsappResponse && (whatsappResponse.messages || whatsappResponse.id) && !whatsappResponse.error);

      // Citas para hoy o mañana: el recordatorio diario (09:00) ya no llega a tiempo o llegaría
      // a las pocas horas de reservar. El mensaje que acabamos de enviar hace de recordatorio,
      // así que se marca como enviado para no mandar otro.
      const esReservaOPendiente =
        action === "create" || (action === "status_change" && finalStatus === "Pendiente");
      if (whatsappSent && esReservaOPendiente && appointmentId && reservaHaceDeRecordatorio(dtInfo.isoStart)) {
        try {
          await supabase
            .from("citas_generadas_v2")
            .update({
              recordatorio_enviado: true,
              fecha_recordatorio: new Date().toISOString(),
              notas: notasConRecordatorioEnviado(savedRecord?.notas ?? previousRecord?.notas),
              updated_at: new Date().toISOString(),
            })
            .eq("id_cita", Number(appointmentId));
        } catch (markErr) {
          console.warn("[Citas API] No se pudo marcar el recordatorio como enviado:", markErr);
        }
      }
    }

    // Al paciente (portal o web) solo se le devuelve lo imprescindible
    if (!request.headers.get("authorization")) {
      return NextResponse.json({
        success: true,
        id_cita: savedRecord?.id_cita ?? null,
        estado: savedRecord?.estado ?? finalStatus,
        whatsappSent,
      });
    }

    return NextResponse.json({
      success: true,
      cita: savedRecord,
      whatsappSent,
      normalizedPhone,
      messageSent: messageText
    });

  } catch (error: any) {
    if (error instanceof AuthError) return authErrorResponse(error);
    console.error("[Citas API] ❌ Error procesando cita:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Error al procesar la cita" },
      { status: 500 }
    );
  }
}
