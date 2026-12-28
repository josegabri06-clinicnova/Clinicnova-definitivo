import { limitarPorIp } from "@/lib/rate-limit";
import { NextRequest, NextResponse } from "next/server";
import { supabase, buscarClinica, getCalendarForWorker, normalizeAppointmentStatus } from "@/lib/supabase";
import { obtenerPerfilClinica, obtenerTratamientosClinica } from "@/lib/especialidades-clinica";
import { DateTime } from "luxon";
import { accesoPortalDesdePeticion } from "@/lib/enlaces-firmados";

export async function GET(request: NextRequest) {
  const limitado = await limitarPorIp(request, "portal-data", 60, 60);
  if (limitado) return limitado;
  try {
    const { searchParams } = new URL(request.url);
    // Con enlace secreto (t) se ven las citas de ese paciente. Sin él, solo los datos públicos
    // de la clínica (doctores, tratamientos, horario) para poder reservar.
    const acceso = accesoPortalDesdePeticion(request);
    const clinicId = acceso ? acceso.clinicId : Number(searchParams.get("clinic") || searchParams.get("clinicId") || 0);
    const phoneParam = acceso ? acceso.telefono : "";

    // 1. Obtener datos de la clínica (sin clínica válida no se muestra ninguna agenda)
    const clinicaEncontrada = clinicId ? await buscarClinica(clinicId) : null;
    if (!clinicaEncontrada) {
      return NextResponse.json({ success: false, enlaceInvalido: true, error: "Enlace no válido." }, { status: 404 });
    }
    const clinic = clinicaEncontrada;
    const perfilClinica = obtenerPerfilClinica(clinic);
    const clinicTreatments = obtenerTratamientosClinica(clinic);

    // 2. Obtener doctores activos de la clínica
    let doctors: any[] = [];
    if (supabase) {
      const { data: workersData } = await supabase
        .from("trabajadores_v2")
        .select("id_trabajador, nombre, especialidad, rol, id_calendario_google, activo")
        .eq("id_clinica", clinicId)
        .eq("activo", true)
        .order("id_trabajador", { ascending: true });

      if (workersData && workersData.length > 0) {
        doctors = workersData.map((w) => ({
          id: w.id_trabajador,
          name: w.nombre,
          specialty: w.especialidad || perfilClinica.defaultSpecialty,
          role: w.rol || "especialista",
          hasCustomCalendar: !!w.id_calendario_google,
        }));
      }
    }

    // Si no hay doctores registrados, proveer un especialista genérico de la clínica
    if (doctors.length === 0) {
      doctors = [
        { id: 1, name: "Especialista de turno", specialty: perfilClinica.defaultSpecialty, role: "especialista" },
      ];
    }

    // 3. Obtener citas activas del paciente si se especificó teléfono
    let activeAppointments: any[] = [];
    const cleanPhone = phoneParam.replace(/\D/g, "");
    if (cleanPhone && supabase) {
      const tz = clinic.timezone || "Europe/Madrid";
      const nowIso = DateTime.now().setZone(tz).toISO()!;

      // Buscar citas con teléfono exacto o sufijo de 9 dígitos
      const phoneSuffix = cleanPhone.slice(-9);

      const { data: apptsData } = await supabase
        .from("citas_generadas_v2")
        .select("*")
        .eq("id_clinica", clinicId)
        .or(`telefono.ilike.%${phoneSuffix}%,telefono.eq.${cleanPhone}`)
        .gte("fecha", nowIso.slice(0, 10))
        .not("estado", "in", '("Cancelada","cancelled","Cancelado","No Show","no_show")')
        .order("fecha", { ascending: true });

      if (apptsData && apptsData.length > 0) {
        const doctorById = new Map<number, string>(doctors.map((d) => [Number(d.id), String(d.name)]));
        activeAppointments = apptsData.map((a) => {
          const dt = a.fecha ? DateTime.fromISO(a.fecha, { zone: tz }) : null;
          const notas = String(a.notas || "").toLowerCase();
          const estado = normalizeAppointmentStatus(a.estado || "Confirmada");
          return {
            id: a.id_cita,
            date: dt && dt.isValid ? dt.toFormat("yyyy-MM-dd") : a.fecha,
            dateFormatted: dt && dt.isValid ? dt.setLocale("es").toFormat("EEEE, d 'de' MMMM 'de' yyyy") : a.fecha,
            time: dt && dt.isValid ? dt.toFormat("HH:mm") : "10:00",
            doctor: doctorById.get(Number(a.id_trabajador)) || a.doctor || "Especialista",
            treatment: a.motivo || "Consulta General",
            status: estado,
            // Solo un booleano: las notas internas de la clínica no salen al portal
            attendanceConfirmed:
              estado === "Confirmada" &&
              (notas.includes("asistencia confirmada") || notas.includes("[confirmed_attendance]")),
            patientName: a.nombre_cliente || "Paciente",
            googleCalendarEventId: a.google_calendar_event_id,
          };
        });
      }
    }

    const safeSchedule =
      typeof clinic.horario_atencion === "string" && clinic.horario_atencion.trim()
        ? clinic.horario_atencion.trim()
        : clinic.horario_atencion && typeof clinic.horario_atencion === "object"
          ? (() => {
              const h = clinic.horario_atencion as any;
              const l = h.lunes?.inicio && h.lunes?.fin ? `L-J ${h.lunes.inicio} - ${h.lunes.fin}` : "";
              const v = h.viernes?.inicio && h.viernes?.fin ? `V ${h.viernes.inicio} - ${h.viernes.fin}` : "";
              return [l, v].filter(Boolean).join(" · ") || "L-V 09:00 - 20:00 h";
            })()
          : "L-V 09:00 - 14:30 / 16:00 - 20:30 h";

    return NextResponse.json({
      success: true,
      clinic: {
        id: Number(clinic.id_clinica),
        name: typeof clinic.nombre_clinica === "string" ? clinic.nombre_clinica : perfilClinica.defaultClinicFallbackName,
        phone: typeof clinic.telefono === "string" ? clinic.telefono : "",
        address: typeof (clinic as any).direccion === "string" ? (clinic as any).direccion : "",
        city: typeof (clinic as any).ciudad === "string" ? (clinic as any).ciudad : "",
        schedule: safeSchedule,
        timezone: typeof clinic.timezone === "string" ? clinic.timezone : "Europe/Madrid",
        emoji: perfilClinica.emoji,
        tipoClinica: perfilClinica.id,
        footerLabel: perfilClinica.footerLabel,
      },
      doctors,
      treatments: clinicTreatments,
      activeAppointments,
      // Teléfono del paciente del enlace secreto (null si se entra sin enlace)
      paciente: acceso ? { telefono: acceso.telefono } : null,
    });
  } catch (error: any) {
    console.error("[Portal Data API] Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Error al cargar datos del portal" },
      { status: 500 }
    );
  }
}
