import { verificarPlantilla, type Revision } from "./plantilla-adelanto";
import { createHash } from "node:crypto";
import { DateTime } from "luxon";
import { respuestaAdelanto, duracionReal } from "./adelanto";
import { getServiceClient } from "./server-auth";
import {
  clearSlotsCache,
  comprobarCalendarioAdelanto,
  ErrorAgenda,
  type ContextoCalendarioCompartido,
} from "./google-calendar";
import { normalizarTelefono, puedeRecibirOpcionales, PIE_BAJA } from "./privacidad-paciente";
import { reservaHaceDeRecordatorio } from "./recordatorios-cita";
import {
  sendInteractiveButtons,
  sendTextMessage,
  sendOfficialSlotRecoveryTemplate,
  isCustomer24hWindowOpen,
} from "./whatsapp";

export const MARCA_HUECO_SISTEMA = "[hueco_sistema";
export const MARCA_CASCADA_1 = "[cascada:1]";
export const MARGEN_MINIMO_ADELANTO_DEFAULT = 90;
const MAX_OFERTAS_ACTIVAS = 3;
const MAX_OFERTAS_POR_HUECO = 9;

export function esHuecoSistema(notas?: string | null): boolean {
  return typeof notas === "string" && notas.includes(MARCA_HUECO_SISTEMA);
}

export function adelantosHabilitadosEnClinica(clinicaRow: any): boolean {
  if (!clinicaRow) return false;
  if (clinicaRow.adelantos_activos === false) return false;
  const horario = clinicaRow.horario_atencion;
  if (horario && typeof horario === "object" && !Array.isArray(horario) && horario.adelantos_activos === false) {
    return false;
  }
  return true;
}

export function margenMinimoAdelantoEnClinica(clinicaRow: any): number {
  const horario =
    clinicaRow?.horario_atencion &&
    typeof clinicaRow.horario_atencion === "object" &&
    !Array.isArray(clinicaRow.horario_atencion)
      ? clinicaRow.horario_atencion
      : null;
  const raw = Number(clinicaRow?.adelantos_margen_min ?? horario?.adelantos_margen_min);
  if (Number.isFinite(raw) && raw >= 30 && raw <= 360) {
    return Math.round(raw);
  }
  return MARGEN_MINIMO_ADELANTO_DEFAULT;
}

type Propuesta = {
  oferta: string;
  telefono: string;
  paciente: string | null;
  inicio: string;
  anterior: string;
  anterior_fin: string;
  profesional: number;
  evento: string | null;
};

const tabla = "ofertas_adelanto";

function habilitadoEntorno(clinicId: number): boolean {
  if (process.env.ACTIVAR_ADELANTOS === "false") return false;
  const filtro = process.env.ADELANTOS_CLINICAS?.trim();
  if (filtro) {
    return filtro.split(",").some((id) => id.trim() === String(clinicId));
  }
  return true;
}

const enviado = (r: any): string | null => (!r?.error && r?.messages?.[0]?.id) || null;
const fin = (o: Pick<Propuesta, "inicio" | "anterior" | "anterior_fin">) =>
  new Date(Date.parse(o.inicio) + (Date.parse(o.anterior_fin) - Date.parse(o.anterior))).toISOString();

function limpiarTelefonoCandidato(raw: unknown): string {
  const digits = String(raw || "").replace(/\D/g, "").replace(/^00/, "");
  if (!digits) return "";
  return normalizarTelefono(digits.length === 9 ? `34${digits}` : digits);
}

function huellaHex(telefono: string): string {
  return "\\x" + createHash("sha256").update(telefono).digest("hex");
}

/** Convierte una fecha de citas_generadas_v2 (con o sin huso) al instante timestamptz que guarda Postgres en ofertas_adelanto. */
function aInstanteSql(raw: string): string {
  const limpio = String(raw || "").trim().replace(" ", "T");
  return /(Z|[+-]\d{2}:?\d{2})$/i.test(limpio)
    ? new Date(limpio).toISOString()
    : new Date(limpio + "Z").toISOString();
}

type IntervaloGuardado = { inicio: string; fin: string; anterior: string; anterior_fin: string };
type Horario = { fecha: string; fecha_fin: string };

// En algunas instalaciones las citas son timestamp sin zona y las ofertas
// son timestamptz. Conservar la instantánea SQL para los bloqueos y utilizar
// los instantes reales de la agenda para Calendar y los mensajes.
export function horasDeAgenda(o: IntervaloGuardado, hueco: Horario, cita: Horario, zona: string) {
  function fecha(raw: string, guardada: string) {
    const local = DateTime.fromISO(String(raw || "").replace(" ", "T"), { zone: zona });
    const instante = DateTime.fromISO(guardada, { zone: "utc" });
    if (!local.isValid || !instante.isValid) return null;
    const sinZona = !/(Z|[+-]\d{2}:?\d{2})$/i.test(raw);
    if (sinZona) {
      const reloj = DateTime.fromISO(String(raw || "").replace(" ", "T"), { zone: "utc" });
      if (
        local.getPossibleOffsets().length !== 1 ||
        local.setZone("utc", { keepLocalTime: true }).toMillis() !== reloj.toMillis()
      ) {
        return null;
      }
      if (reloj.toMillis() !== instante.toMillis() && local.toMillis() !== instante.toMillis()) return null;
    } else if (local.toMillis() !== instante.toMillis()) {
      return null;
    }
    return local.toUTC().toISO();
  }
  const inicio = fecha(hueco.fecha, o.inicio);
  const hasta = fecha(hueco.fecha_fin, o.fin);
  const anterior = fecha(cita.fecha, o.anterior);
  const anterior_fin = fecha(cita.fecha_fin, o.anterior_fin);
  if (!inicio || !hasta || !anterior || !anterior_fin || Date.parse(inicio) <= Date.now()) return null;
  const duracion = Date.parse(anterior_fin) - Date.parse(anterior);
  if (
    duracion <= 0 ||
    duracion > Date.parse(hasta) - Date.parse(inicio) ||
    duracion !== Date.parse(o.anterior_fin) - Date.parse(o.anterior) ||
    Date.parse(anterior) < Date.parse(hasta)
  ) {
    return null;
  }
  return { inicio, anterior, anterior_fin };
}

async function leerIntervalos(clinicId: number, origen: number, destino: number) {
  const { data, error } = await getServiceClient()
    .from("citas_generadas_v2")
    .select("id_cita,fecha,fecha_fin,estado,telefono,id_googlecalendar,id_trabajador,notas")
    .eq("id_clinica", clinicId)
    .in("id_cita", [origen, destino]);
  if (error) throw new ErrorAgenda("No se pudieron leer los horarios originales.");
  const hueco = data?.find((c) => Number(c.id_cita) === origen);
  const cita = data?.find((c) => Number(c.id_cita) === destino);
  if (
    !hueco ||
    !cita ||
    !["cancelada", "cancelled"].includes(hueco.estado?.toLowerCase()) ||
    !["confirmada", "pendiente"].includes(cita.estado?.toLowerCase()) ||
    !hueco.id_trabajador ||
    hueco.id_trabajador !== cita.id_trabajador
  ) {
    return null;
  }
  return { hueco, cita };
}

async function leerClinicaAdelantos(clinicId: number) {
  const { data } = await getServiceClient()
    .from("clinicas")
    .select("*")
    .eq("id_clinica", clinicId)
    .eq("activo", true)
    .maybeSingle();
  if (!data) return { emisor: null, pausadaEnPanel: false };
  const pausadaEnPanel = !adelantosHabilitadosEnClinica(data);
  const phone = String(data.whatsapp_phone_number_id || data.phone_number_id || "").trim();
  const margenMin = margenMinimoAdelantoEnClinica(data);
  if (
    pausadaEnPanel ||
    !/^\d+$/.test(phone) ||
    data.automation_enabled === false ||
    data.whatsapp_connection_status === "disconnected"
  ) {
    return { emisor: null, pausadaEnPanel, zona: data.timezone || "Europe/Madrid", margenMin };
  }
  return {
    pausadaEnPanel: false,
    zona: data.timezone || "Europe/Madrid",
    margenMin,
    emisor: {
      phone,
      waba: String(data.whatsapp_waba_id || data.waba_id || "").trim(),
      nombre: data.nombre_clinica || "la clínica",
      zona: data.timezone || "Europe/Madrid",
      margenMin,
    },
  };
}

async function emisor(clinicId: number) {
  const info = await leerClinicaAdelantos(clinicId);
  return info.emisor;
}

type InfoProfesional = {
  id: number;
  nombre: string;
  calendario: string | null;
  compartido: boolean;
  otrosDoctores: string[];
};

async function profesional(clinicId: number, workerId: number): Promise<InfoProfesional> {
  const { data } = await getServiceClient()
    .from("trabajadores_v2")
    .select("*")
    .eq("id_clinica", clinicId);

  const lista = Array.isArray(data) ? data : data ? [data] : [];
  const target =
    lista.find((w: any) => Number(w.id_trabajador) === Number(workerId)) ||
    (lista.length === 1 && lista[0]?.id_trabajador === undefined ? lista[0] : null);

  if (!target || target.activo === false) throw new Error("Profesional no disponible");

  const calDefault = (process.env.GOOGLE_CALENDAR_ID || "").trim();
  const calEfectivo = String(target.id_calendario_google || calDefault || "").trim().toLowerCase();
  const hermanosMismoCalendario = calEfectivo
    ? lista.filter((w: any) => {
        if (w === target || w.activo === false) return false;
        const wCal = String(w.id_calendario_google || calDefault || "").trim().toLowerCase();
        return wCal === calEfectivo;
      })
    : [];

  return {
    id: workerId,
    nombre: target.nombre || "el especialista",
    calendario: target.id_calendario_google || null,
    compartido: hermanosMismoCalendario.length > 0,
    otrosDoctores: hermanosMismoCalendario.map((w: any) => String(w.nombre || "").trim()).filter(Boolean),
  };
}

async function verificarCalendarioDoctor(
  clinicId: number,
  doctor: InfoProfesional,
  evento: string | null,
  anterior: string,
  anteriorFin: string,
  inicio: string,
  finHueco: string,
  zona: string
) {
  if (!doctor.compartido) {
    return comprobarCalendarioAdelanto(doctor.calendario, evento, anterior, anteriorFin, inicio, finHueco);
  }
  // En clínicas donde varios especialistas comparten un único Google Calendar, obtenemos los IDs de
  // evento de los OTROS especialistas en ese tramo horario para que no bloqueen falsamente a este doctor.
  const desdeLocal = DateTime.fromISO(inicio, { zone: zona }).minus({ hours: 6 }).toFormat("yyyy-MM-dd'T'HH:mm:ss");
  const hastaLocal = DateTime.fromISO(finHueco, { zone: zona }).plus({ hours: 6 }).toFormat("yyyy-MM-dd'T'HH:mm:ss");
  const { data: citasOtros } = await getServiceClient()
    .from("citas_generadas_v2")
    .select("id_trabajador,estado,id_googlecalendar")
    .eq("id_clinica", clinicId)
    .gte("fecha", desdeLocal)
    .lte("fecha", hastaLocal);

  const eventosOtrosDoctores = (citasOtros || [])
    .filter(
      (c: any) =>
        Number(c.id_trabajador) !== Number(doctor.id) &&
        !["cancelada", "cancelled"].includes(String(c.estado || "").toLowerCase()) &&
        typeof c.id_googlecalendar === "string" &&
        c.id_googlecalendar.trim().length > 0
    )
    .map((c: any) => c.id_googlecalendar.trim());

  const contexto: ContextoCalendarioCompartido = {
    compartido: true,
    eventosOtrosDoctores,
    otrosDoctores: doctor.otrosDoctores,
    doctorActual: doctor.nombre,
  };
  return comprobarCalendarioAdelanto(doctor.calendario, evento, anterior, anteriorFin, inicio, finHueco, contexto);
}

async function registrar(clinicId: number, id: string, cambios: Record<string, unknown>, estado: string) {
  const { error } = await getServiceClient()
    .from(tabla)
    .update(cambios)
    .eq("id_clinica", clinicId)
    .eq("id", id)
    .eq("estado", estado);
  if (error) console.error("[Adelantos] No se pudo registrar el resultado", error.code);
}

// Cada cancelación se prepara una sola vez, incluso si se repite el webhook.
export async function triggerSlotRecovery({
  clinicId,
  cancelledAppointmentId,
}: {
  clinicId: number;
  cancelledAppointmentId: string | number;
}) {
  if (
    !habilitadoEntorno(clinicId) ||
    !process.env.META_APP_SECRET ||
    !process.env.META_WA_ACCESS_TOKEN ||
    !clinicId ||
    !cancelledAppointmentId
  ) {
    return;
  }
  try {
    const clinica = await emisor(clinicId);
    if (!clinica) return;
    const { data, error } = await getServiceClient().rpc("preparar_adelantos", {
      p_clinica: clinicId,
      p_origen: cancelledAppointmentId,
    });
    if (error) throw error;
    const ofertas = (data || []) as Propuesta[];
    if (!ofertas.length) return;
    const { data: filas, error: fallo } = await getServiceClient()
      .from(tabla)
      .select("id,origen,destino,fin")
      .eq("id_clinica", clinicId)
      .eq("estado", "preparada")
      .in(
        "id",
        ofertas.map((o) => o.oferta)
      );
    if (fallo) throw fallo;
    let revision: Promise<Revision> | undefined;
    const consultar = () => (revision ??= verificarPlantilla(clinica.waba));
    const resultados = await Promise.allSettled(
      ofertas.map(async (o) => {
        const fila = filas?.find((f) => f.id === o.oferta);
        if (!fila) return false;
        const par = await leerIntervalos(clinicId, Number(fila.origen), Number(fila.destino));
        const horas = par && horasDeAgenda({ ...o, fin: fila.fin }, par.hueco, par.cita, clinica.zona);
        if (
          !horas ||
          Date.parse(horas.inicio) <= Date.now() + clinica.margenMin * 60000 ||
          !par ||
          Number(par.cita.id_trabajador) !== Number(o.profesional) ||
          limpiarTelefonoCandidato(par.cita.telefono) !== o.telefono ||
          par.cita.id_googlecalendar !== o.evento
        ) {
          await registrar(clinicId, o.oferta, { estado: "caducada" }, "preparada");
          return false;
        }
        return enviarOferta(clinicId, clinica, { ...o, ...horas }, consultar);
      })
    );

    // Si alguna de las 3 ofertas iniciales no pudo enviarse (ej. paciente de BAJA), relevar al siguiente candidato.
    if (resultados.some((r) => r.status === "rejected" || r.value === false)) {
      await relevarOfertaSiguiente(clinicId, Number(cancelledAppointmentId));
    }
  } catch (e: any) {
    console.error("[Adelantos] No se pudo preparar el hueco", e?.code || "configuración");
  }
}

/**
 * Dispara el Motor Anti-Huecos cuando un hueco queda libre por REAGENDAMIENTO / MODIFICACIÓN
 * o por CASCADA (máximo 1 salto para cubrir el hueco que dejó el paciente que adelantó su cita).
 */
export async function triggerSlotRecoveryFromVacatedSlot({
  clinicId,
  workerId,
  previousStart,
  previousEnd,
  newStart,
  newEnd,
  newWorkerId,
  patientPhone,
  patientName,
  motivo,
  clienteId,
  esCascada = false,
}: {
  clinicId: number;
  workerId: number;
  previousStart: string;
  previousEnd?: string | null;
  newStart?: string | null;
  newEnd?: string | null;
  newWorkerId?: number | null;
  patientPhone?: string | null;
  patientName?: string | null;
  motivo?: string | null;
  clienteId?: number | string | null;
  esCascada?: boolean;
}) {
  if (
    !habilitadoEntorno(clinicId) ||
    !process.env.META_APP_SECRET ||
    !process.env.META_WA_ACCESS_TOKEN ||
    !clinicId ||
    !workerId ||
    !previousStart
  ) {
    return;
  }
  try {
    const clinica = await emisor(clinicId);
    if (!clinica) return;

    const zona = clinica.zona;
    const prevStartDt = DateTime.fromISO(String(previousStart).replace(" ", "T"), { zone: zona }).startOf("minute");
    if (!prevStartDt.isValid || prevStartDt.toMillis() <= Date.now() + clinica.margenMin * 60 * 1000) return;

    let prevEndDt = previousEnd
      ? DateTime.fromISO(String(previousEnd).replace(" ", "T"), { zone: zona }).startOf("minute")
      : prevStartDt.plus({ minutes: 30 });
    if (!prevEndDt.isValid || prevEndDt <= prevStartDt) {
      prevEndDt = prevStartDt.plus({ minutes: 30 });
    }
    const durMin = prevEndDt.diff(prevStartDt, "minutes").minutes;
    if (durMin < 15 || durMin > 1440) return;

    // Si la cita se movió con el mismo especialista y el nuevo horario aún solapa el hueco anterior, no está libre.
    if (newStart && Number(newWorkerId ?? workerId) === Number(workerId)) {
      const nStart = DateTime.fromISO(String(newStart).replace(" ", "T"), { zone: zona });
      const nEnd = newEnd
        ? DateTime.fromISO(String(newEnd).replace(" ", "T"), { zone: zona })
        : nStart.plus({ minutes: durMin });
      if (nStart.isValid && nEnd.isValid && nStart < prevEndDt && nEnd > prevStartDt) {
        return;
      }
    }

    const db = getServiceClient();
    const startLocalIso = prevStartDt.setZone(zona).toISO({ suppressMilliseconds: true })!;
    const endLocalIso = prevEndDt.setZone(zona).toISO({ suppressMilliseconds: true })!;

    const etiquetaNotas = esCascada
      ? `${MARCA_HUECO_SISTEMA}:cascada]${MARCA_CASCADA_1}`
      : `${MARCA_HUECO_SISTEMA}:reagendada]`;

    const { data: huecoInsertado, error } = await db
      .from("citas_generadas_v2")
      .insert({
        id_clinica: clinicId,
        id_trabajador: workerId,
        id_cliente: clienteId ? Number(clienteId) : null,
        telefono: String(patientPhone || "").replace(/\D/g, ""),
        nombre_cliente: patientName || "Paciente",
        motivo: motivo || "Hueco liberado",
        estado: "Cancelada",
        notas: etiquetaNotas,
        fecha: startLocalIso,
        fecha_fin: endLocalIso,
        recordatorio_enviado: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .select("id_cita")
      .maybeSingle();

    if (error || !huecoInsertado?.id_cita) return;
    await triggerSlotRecovery({ clinicId, cancelledAppointmentId: huecoInsertado.id_cita });
  } catch (e: any) {
    console.warn("[Adelantos] No se pudo registrar hueco por reagendamiento/cascada:", e?.message || e);
  }
}

/**
 * Relevo automático: cuando un candidato rechaza ("Mantener mi cita") o falla antes del envío,
 * ofrece el hueco al siguiente paciente elegible (4º, 5º, 6º...) mientras el hueco siga libre.
 */
export async function relevarOfertaSiguiente(clinicId: number, origenId: number): Promise<boolean> {
  if (
    !habilitadoEntorno(clinicId) ||
    !process.env.META_APP_SECRET ||
    !process.env.META_WA_ACCESS_TOKEN ||
    !clinicId ||
    !origenId
  ) {
    return false;
  }
  try {
    const clinica = await emisor(clinicId);
    if (!clinica) return false;
    const db = getServiceClient();

    const { data: existentes, error: errOf } = await db
      .from(tabla)
      .select("id,destino,estado,vence,huella")
      .eq("id_clinica", clinicId)
      .eq("origen", origenId);

    if (errOf || !Array.isArray(existentes) || existentes.length === 0) return false;
    if (existentes.length >= MAX_OFERTAS_POR_HUECO) return false;
    if (existentes.some((o: any) => o.estado === "aceptada")) return false;

    const activas = existentes.filter(
      (o: any) => o.estado === "preparada" || (o.estado === "enviada" && Date.parse(o.vence) > Date.now())
    ).length;
    if (activas >= MAX_OFERTAS_ACTIVAS) return false;

    const { data: huecoRows } = await db
      .from("citas_generadas_v2")
      .select("*")
      .eq("id_clinica", clinicId)
      .eq("id_cita", origenId);
    const h = huecoRows?.[0];
    if (
      !h ||
      !["cancelada", "cancelled"].includes(String(h.estado || "").toLowerCase()) ||
      !h.id_trabajador ||
      !h.fecha ||
      !h.fecha_fin
    ) {
      return false;
    }

    const hInicioDt = DateTime.fromISO(String(h.fecha).replace(" ", "T"), { zone: clinica.zona });
    const hFinDt = DateTime.fromISO(String(h.fecha_fin).replace(" ", "T"), { zone: clinica.zona });
    if (!hInicioDt.isValid || !hFinDt.isValid || hInicioDt.toMillis() <= Date.now() + clinica.margenMin * 60 * 1000) {
      return false;
    }
    const huecoMinutos = hFinDt.diff(hInicioDt, "minutes").minutes;
    if (huecoMinutos <= 0 || huecoMinutos > 1440) return false;

    const hasta14d = hInicioDt.plus({ days: 14 }).toFormat("yyyy-MM-dd'T'HH:mm:ss");
    const desdeSolape = hInicioDt.minus({ hours: 4 }).toFormat("yyyy-MM-dd'T'HH:mm:ss");

    const { data: agendaRows } = await db
      .from("citas_generadas_v2")
      .select("*")
      .eq("id_clinica", clinicId)
      .gte("fecha", desdeSolape)
      .lte("fecha", hasta14d)
      .order("fecha", { ascending: true })
      .limit(300);

    if (!Array.isArray(agendaRows) || agendaRows.length === 0) return false;

    const activasAgenda = agendaRows.filter(
      (x: any) => !["cancelada", "cancelled"].includes(String(x.estado || "").toLowerCase())
    );

    // Verificar que ningún otro paciente o recepción haya ocupado ya el hueco del especialista
    const huecoOcupado = activasAgenda.some((x: any) => {
      if (Number(x.id_trabajador) !== Number(h.id_trabajador)) return false;
      const xStart = DateTime.fromISO(String(x.fecha).replace(" ", "T"), { zone: clinica.zona });
      const xEnd = x.fecha_fin
        ? DateTime.fromISO(String(x.fecha_fin).replace(" ", "T"), { zone: clinica.zona })
        : xStart.plus({ minutes: 60 });
      return xStart.isValid && xEnd.isValid && xStart < hFinDt && xEnd > hInicioDt;
    });
    if (huecoOcupado) return false;

    const huellasUsadas = new Set(existentes.map((o: any) => String(o.huella || "").toLowerCase()));
    const destinosUsados = new Set(existentes.map((o: any) => Number(o.destino)));
    const telCancelado = limpiarTelefonoCandidato(h.telefono);
    const gabineteHueco = String(h.id_gabinete ?? "");

    const faltan = Math.min(MAX_OFERTAS_ACTIVAS - activas, MAX_OFERTAS_POR_HUECO - existentes.length);
    if (faltan <= 0) return false;

    let revision: Promise<Revision> | undefined;
    const consultar = () => (revision ??= verificarPlantilla(clinica.waba));
    let enviados = 0;

    for (const c of activasAgenda) {
      if (enviados >= faltan) break;
      if (destinosUsados.has(Number(c.id_cita))) continue;
      if (Number(c.id_trabajador) !== Number(h.id_trabajador)) continue;
      if (String(c.id_gabinete ?? "") !== gabineteHueco) continue;
      if (!["confirmada", "pendiente"].includes(String(c.estado || "").toLowerCase())) continue;
      if (!c.fecha || !c.fecha_fin) continue;

      const cStart = DateTime.fromISO(String(c.fecha).replace(" ", "T"), { zone: clinica.zona });
      const cEnd = DateTime.fromISO(String(c.fecha_fin).replace(" ", "T"), { zone: clinica.zona });
      if (!cStart.isValid || !cEnd.isValid || cStart < hFinDt) continue;
      if (cStart > hInicioDt.plus({ days: 14 })) continue;

      const durCita = duracionReal({
        fecha: cStart.toUTC().toISO()!,
        fecha_fin: cEnd.toUTC().toISO()!,
        id_trabajador: Number(c.id_trabajador),
      });
      if (durCita <= 0 || durCita > huecoMinutos) continue;

      const tel = limpiarTelefonoCandidato(c.telefono);
      if (!/^[1-9][0-9]{8,14}$/.test(tel) || tel === telCancelado) continue;

      const huella = huellaHex(tel);
      if (huellasUsadas.has(huella.toLowerCase())) continue;
      huellasUsadas.add(huella.toLowerCase());

      if (!(await puedeRecibirOpcionales(tel, clinicId))) continue;

      // Verificar que este paciente no tenga ya otra cita solapada con el nuevo horario
      const finNuevoPaciente = hInicioDt.plus({ minutes: durCita });
      const pacienteOcupado = activasAgenda.some((x: any) => {
        if (limpiarTelefonoCandidato(x.telefono) !== tel) return false;
        const xStart = DateTime.fromISO(String(x.fecha).replace(" ", "T"), { zone: clinica.zona });
        const xEnd = x.fecha_fin
          ? DateTime.fromISO(String(x.fecha_fin).replace(" ", "T"), { zone: clinica.zona })
          : xStart.plus({ minutes: 60 });
        return xStart.isValid && xEnd.isValid && xStart < finNuevoPaciente && xEnd > hInicioDt;
      });
      if (pacienteOcupado) continue;

      const inicioSql = aInstanteSql(h.fecha);
      const finSql = aInstanteSql(h.fecha_fin);
      const anteriorSql = aInstanteSql(c.fecha);
      const anteriorFinSql = aInstanteSql(c.fecha_fin);
      const venceMs = Math.min(Date.parse(inicioSql), Date.now() + 24 * 3600 * 1000);
      if (venceMs <= Date.now()) continue;

      const { data: nuevaOferta, error: errIns } = await db
        .from(tabla)
        .insert({
          id_clinica: clinicId,
          id_trabajador: Number(h.id_trabajador),
          origen: origenId,
          destino: Number(c.id_cita),
          inicio: inicioSql,
          fin: finSql,
          anterior: anteriorSql,
          anterior_fin: anteriorFinSql,
          huella,
          gabinete: h.id_gabinete != null ? String(h.id_gabinete) : null,
          cliente: c.id_cliente != null ? String(c.id_cliente) : null,
          vence: new Date(venceMs).toISOString(),
          estado: "preparada",
        })
        .select("id,fin")
        .maybeSingle();

      if (errIns || !nuevaOferta?.id) continue;

      const horas = horasDeAgenda(
        { inicio: inicioSql, fin: finSql, anterior: anteriorSql, anterior_fin: anteriorFinSql },
        h,
        c,
        clinica.zona
      );
      if (!horas) {
        await registrar(clinicId, nuevaOferta.id, { estado: "caducada" }, "preparada");
        continue;
      }

      const ok = await enviarOferta(
        clinicId,
        clinica,
        {
          oferta: nuevaOferta.id,
          telefono: tel,
          paciente: c.nombre_cliente || "Paciente",
          ...horas,
          profesional: Number(h.id_trabajador),
          evento: c.id_googlecalendar || null,
        },
        consultar
      );
      if (ok) enviados++;
    }

    return enviados > 0;
  } catch (e: any) {
    console.warn("[Adelantos] Error en relevo automático:", e?.message || e);
    return false;
  }
}

async function enviarOferta(
  clinicId: number,
  clinica: NonNullable<Awaited<ReturnType<typeof emisor>>>,
  o: Propuesta,
  consultar: () => Promise<Revision>
) {
  let mensaje: string | null = null;
  let calendario: string | null = "revisar";
  let caducadaPorMargen = false;
  try {
    const doctor = await profesional(clinicId, o.profesional);
    await verificarCalendarioDoctor(
      clinicId,
      doctor,
      o.evento,
      o.anterior,
      o.anterior_fin,
      o.inicio,
      fin(o),
      clinica.zona
    );
    calendario = null;
    const fecha = DateTime.fromISO(o.inicio, { zone: clinica.zona });
    if (!fecha.isValid || fecha.toMillis() <= Date.now() + clinica.margenMin * 60000) {
      caducadaPorMargen = true;
      return false;
    }
    if (!(await puedeRecibirOpcionales(o.telefono, clinicId))) {
      return false;
    }
    const newDate = fecha.toFormat("dd/MM/yyyy");
    const newTime = fecha.toFormat("HH:mm");
    const patientName = o.paciente?.trim() || "paciente";
    const abierta = await isCustomer24hWindowOpen(o.telefono, clinica.phone);
    const respuesta = abierta
      ? await sendInteractiveButtons(
          o.telefono,
          `Hola, ${patientName}. En ${clinica.nombre} se ha liberado el ${newDate} a las ${newTime} con ${doctor.nombre}. ` +
            `¿Quieres adelantar tu cita del ${DateTime.fromISO(o.anterior, { zone: clinica.zona }).toFormat("dd/MM 'a las' HH:mm")}? ` +
            "Espera la confirmación antes de cambiar tus planes." +
            PIE_BAJA,
          [
            { id: "rec_yes_" + o.oferta, title: "Sí, adelantar cita" },
            { id: "rec_no_" + o.oferta, title: "Mantener mi cita" },
          ],
          undefined,
          undefined,
          clinica.phone
        )
      : null;
    // No reintentar un envío de resultado incierto. Meta puede haberlo recibido.
    if (!abierta || respuesta?.error) {
      const plantilla = await consultar();
      if (plantilla.compatible === false) return false;
      const anterior = DateTime.fromISO(o.anterior, { zone: clinica.zona });
      mensaje = enviado(
        await sendOfficialSlotRecoveryTemplate({
          to: o.telefono,
          patientName,
          clinicName: clinica.nombre,
          doctorName: doctor.nombre,
          newDate,
          newTime,
          offerId: o.oferta,
          phoneNumberId: clinica.phone,
          idioma: plantilla.idioma,
          original:
            plantilla.variables === 7
              ? [anterior.toFormat("dd/MM/yyyy"), anterior.toFormat("HH:mm")]
              : undefined,
        })
      );
    } else {
      mensaje = enviado(respuesta);
    }
    return !!mensaje;
  } catch (e) {
    if (calendario) {
      console.warn("[Adelantos]", e instanceof ErrorAgenda ? e.message : "No se pudo verificar el profesional");
    }
    return false;
  } finally {
    await registrar(
      clinicId,
      o.oferta,
      {
        estado: mensaje ? "enviada" : caducadaPorMargen ? "caducada" : "fallida",
        mensaje_id: mensaje,
        calendario,
      },
      "preparada"
    );
  }
}

export async function responderAdelanto(button: string, from: string, clinicId: number, phoneId: string) {
  const responder = (texto: string) => sendTextMessage(from, texto, phoneId);
  const cerrada = () =>
    responder(
      "Esta oferta ya no está disponible. Este mensaje no ha cambiado tu cita. Escribe RECEPCIÓN si necesitas comprobarla."
    );
  const revisar = () =>
    responder(
      "No puedo verificar el adelanto ahora. Espera la confirmación de recepción antes de cambiar tus planes."
    );
  const accion = respuestaAdelanto(button);
  if (!accion || !habilitadoEntorno(clinicId)) return cerrada();
  const clinica = await emisor(clinicId);
  if (!clinica || clinica.phone !== phoneId) return;
  const db = getServiceClient();
  const telefono = normalizarTelefono(from);
  const { data: o, error } = await db
    .from(tabla)
    .select("origen,destino,id_trabajador,inicio,fin,anterior,anterior_fin,estado,vence")
    .eq("id", accion.oferta)
    .eq("id_clinica", clinicId)
    .eq("huella", huellaHex(telefono))
    .maybeSingle();
  if (error) return revisar();
  if (!o || o.estado !== "enviada" || Date.parse(o.vence) <= Date.now()) return cerrada();

  let mover: (() => Promise<void>) | null = null;
  let evento: string | null = null;
  let inicio = o.inicio;
  let anteriorVerificado = o.anterior;
  let anteriorFinVerificado = o.anterior_fin;
  let notasCitaDestino = "";
  let notasHuecoOrigen = "";

  if (accion.aceptar) {
    try {
      const par = await leerIntervalos(clinicId, Number(o.origen), Number(o.destino));
      if (!par || limpiarTelefonoCandidato(par.cita.telefono) !== telefono) {
        return cerrada();
      }
      const horas = horasDeAgenda(o, par.hueco, par.cita, clinica.zona);
      if (!horas) return cerrada();
      inicio = horas.inicio;
      anteriorVerificado = horas.anterior;
      anteriorFinVerificado = horas.anterior_fin;
      notasCitaDestino = String((par.cita as any).notas || "");
      notasHuecoOrigen = String((par.hueco as any).notas || "");
      evento = par.cita.id_googlecalendar || null;
      const doctor = await profesional(clinicId, o.id_trabajador);
      mover = await verificarCalendarioDoctor(
        clinicId,
        doctor,
        evento,
        horas.anterior,
        horas.anterior_fin,
        inicio,
        fin(horas),
        clinica.zona
      );
    } catch {
      await registrar(clinicId, accion.oferta, { calendario: "revisar" }, "enviada");
      return responder(
        "No se ha podido comprobar el hueco en el calendario. No hemos adelantado la cita. Escribe RECEPCIÓN para consultarlo."
      );
    }
  }

  const { data: estado, error: fallo } = await db.rpc("responder_adelanto", {
    p_clinica: clinicId,
    p_oferta: accion.oferta,
    p_telefono: telefono,
    p_aceptar: accion.aceptar,
    p_evento: evento,
    p_recordatorio: reservaHaceDeRecordatorio(inicio, clinica.zona),
  });
  if (fallo) return revisar();

  if (estado === "rechazada") {
    const respRechazo = await responder(
      "De acuerdo, has rechazado este adelanto. No hemos cambiado tu cita."
    );
    // Relevo automático al siguiente paciente elegible (4º, 5º...) si el hueco sigue disponible
    await relevarOfertaSiguiente(clinicId, Number(o.origen));
    return respRechazo;
  }

  if (estado !== "aceptada") return cerrada();

  clearSlotsCache();
  const fecha = DateTime.fromISO(inicio, { zone: clinica.zona }).toFormat("dd/MM/yyyy 'a las' HH:mm");
  const fechaAnteriorCorta = DateTime.fromISO(anteriorVerificado, { zone: clinica.zona }).toFormat(
    "dd/MM 'a las' HH:mm"
  );

  // Sello visual de ROI para recepción (dispara el aviso "⚡ Hueco Recuperado" en TopBar y el badge en la ficha)
  const baseNotas = notasCitaDestino
    .replace(/\[24h_sent\]/g, "")
    .replace(/\[48h_sent\]/g, "")
    .replace(/(?:⚡\s*)?Cita adelantada por Motor Anti-Huecos[^\n|]*/gi, "")
    .replace(/\|\s*\|/g, "|")
    .trim();
  const selloRoi = `⚡ Cita adelantada por Motor Anti-Huecos (antes ${fechaAnteriorCorta})`;
  const notasConSello = baseNotas ? `${baseNotas} | ${selloRoi}` : selloRoi;

  const [calendario, aviso] = await Promise.allSettled([
    mover ? mover() : Promise.resolve(),
    responder(`✅ Adelanto confirmado en ${clinica.nombre} para el ${fecha}. Esta hora sustituye a la cita anterior.`),
  ]);

  const mensaje = aviso.status === "fulfilled" ? enviado(aviso.value) : null;
  const calOk = !mover || calendario.status === "fulfilled";
  await registrar(
    clinicId,
    accion.oferta,
    {
      calendario: !mover ? "sin_google" : calOk ? "ok" : "revisar",
      aviso: mensaje ? "ok" : "revisar",
      confirmacion_id: mensaje,
    },
    "aceptada"
  );

  // Estampar sello visual de ROI en la cita movida después de registrar el estado oficial de la oferta
  await db
    .from("citas_generadas_v2")
    .update({ notas: notasConSello, updated_at: new Date().toISOString() })
    .eq("id_clinica", clinicId)
    .eq("id_cita", o.destino);

  // Cascada controlada (máximo 1 salto): si esta oferta venía del hueco original (no de una cascada previa)
  // y Google Calendar se actualizó sin error, ofrecemos el hueco que acaba de dejar libre este paciente.
  if (calOk && !notasHuecoOrigen.includes(MARCA_CASCADA_1)) {
    await triggerSlotRecoveryFromVacatedSlot({
      clinicId,
      workerId: Number(o.id_trabajador),
      previousStart: anteriorVerificado,
      previousEnd: anteriorFinVerificado,
      newStart: inicio,
      newEnd: fin({ inicio, anterior: anteriorVerificado, anterior_fin: anteriorFinVerificado }),
      newWorkerId: Number(o.id_trabajador),
      patientPhone: telefono,
      motivo: "Hueco liberado por adelanto",
      esCascada: true,
    });
  }

  return aviso.status === "fulfilled" ? aviso.value : null;
}

export async function falloEntregaAdelanto(clinicId: number, messageId: string) {
  if (!messageId) return;
  const db = getServiceClient();
  const [fallidasRes] = await Promise.all([
    db
      .from(tabla)
      .update({ estado: "fallida" })
      .eq("id_clinica", clinicId)
      .eq("mensaje_id", messageId)
      .eq("estado", "enviada")
      .select("origen"),
    db
      .from(tabla)
      .update({ aviso: "revisar" })
      .eq("id_clinica", clinicId)
      .eq("confirmacion_id", messageId)
      .eq("estado", "aceptada"),
  ]);

  const origenes = Array.from(
    new Set(((fallidasRes as any)?.data || []).map((r: any) => Number(r.origen)).filter(Boolean))
  ) as number[];
  for (const origenId of origenes) {
    await relevarOfertaSiguiente(clinicId, origenId);
  }
}

/** Resumen de los últimos 14 días. Solo se exponen al panel referencias de agenda. */
export async function actividadAdelantos(clinicId: number) {
  const db = getServiceClient();
  const { data, error } = await db
    .from(tabla)
    .select("id_trabajador,origen,destino,estado,vence,creada,calendario,aviso")
    .eq("id_clinica", clinicId)
    .gte("creada", new Date(Date.now() - 14 * 86400000).toISOString())
    .order("creada", { ascending: false })
    .limit(500);
  const infoClinica = await leerClinicaAdelantos(clinicId);
  const clinica = infoClinica.emisor;
  const motivo = !process.env.SUPABASE_SERVICE_ROLE_KEY
    ? "Falta la clave de servidor de Supabase"
    : error
    ? "Revisar la migración de adelantos y los permisos de Supabase"
    : !habilitadoEntorno(clinicId) || infoClinica.pausadaEnPanel
    ? "Envíos pausados"
    : !clinica || !process.env.META_WA_ACCESS_TOKEN || !process.env.META_APP_SECRET
    ? "Revisar la conexión de WhatsApp"
    : null;
  const filas = (data || []).map((o) => {
    const aceptada = o.estado === "aceptada";
    const activa = o.estado === "enviada" && Date.parse(o.vence) > Date.now();
    const revisar = [
      o.calendario === "revisar" || (aceptada && o.calendario === "pendiente")
        ? "Verificar Google Calendar"
        : "",
      o.aviso === "revisar" || (aceptada && o.aviso === "pendiente")
        ? "Comprobar confirmación al paciente"
        : "",
      (o.estado === "fallida" && !o.calendario) ||
      (o.estado === "preparada" && Date.now() - Date.parse(o.creada) > 120000)
        ? "Oferta sin envío confirmado"
        : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const verificable = o.estado === "fallida";
    return {
      destino: o.destino,
      verificable,
      profesional: o.id_trabajador,
      cita: aceptada ? o.destino : o.origen,
      aceptada,
      activa,
      revisar,
    };
  });
  return { motivo, filas, zona: infoClinica.zona || "Europe/Madrid" };
}

/** Revisar sin enviar. Solo el POST confirmado puede reservar un reintento individual. */
export async function revisarOferta(clinicId: number, origen: number, destino: number, enviar: boolean) {
  const db = getServiceClient();
  const clinica = await emisor(clinicId);
  if (!clinica || !habilitadoEntorno(clinicId) || !process.env.META_APP_SECRET || !process.env.META_WA_ACCESS_TOKEN) {
    return { disponible: false, detalle: "Comprueba la conexión y la activación de la clínica." };
  }
  const { data: o, error } = await db
    .from(tabla)
    .select("*")
    .eq("id_clinica", clinicId)
    .eq("origen", origen)
    .eq("destino", destino)
    .order("creada", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !o) return { disponible: false, detalle: "No se encontró la oferta en esta clínica." };
  const plantilla = await verificarPlantilla(clinica.waba);
  const cerrar = (detalle: string) => ({ disponible: false, detalle, plantilla: plantilla.detalle });
  if (o.estado !== "fallida") return cerrar("Esta oferta ya no está pendiente de revisión.");
  if (o.mensaje_id) return cerrar("Meta aceptó el mensaje y después notificó un fallo de entrega. No se volverá a enviar.");
  if (o.calendario !== "revisar") return cerrar("No consta un envío confirmado. Para evitar duplicados, el reintento está bloqueado.");
  if (!(Date.parse(o.vence) > Date.now())) return cerrar("La oferta ya ha caducado.");
  const { data: citas, error: fallo } = await db
    .from("citas_generadas_v2")
    .select("*")
    .eq("id_clinica", clinicId)
    .in("id_cita", [origen, destino]);
  const h = citas?.find((c) => Number(c.id_cita) === origen);
  const c = citas?.find((c) => Number(c.id_cita) === destino);
  if (
    fallo ||
    !h ||
    !c ||
    !["cancelada", "cancelled"].includes(h.estado?.toLowerCase()) ||
    !["confirmada", "pendiente"].includes(c.estado?.toLowerCase()) ||
    [h, c].some(
      (x) =>
        Number(x.id_trabajador) !== Number(o.id_trabajador) ||
        String(x.id_gabinete ?? "") !== String(o.gabinete ?? "")
    ) ||
    String(c.id_cliente ?? "") !== String(o.cliente ?? "")
  ) {
    return cerrar("Las citas ya no coinciden con la oferta original.");
  }
  const horas = horasDeAgenda(o, h, c, clinica.zona);
  if (!horas) return cerrar("El intervalo original ha cambiado, es ambiguo o ya pasó.");
  if (Date.parse(horas.inicio) <= Date.now() + clinica.margenMin * 60000) {
    return cerrar(`Faltan menos de ${clinica.margenMin} minutos para el hueco.`);
  }
  const telefono = limpiarTelefonoCandidato(c.telefono);
  if (
    !telefono ||
    limpiarTelefonoCandidato(h.telefono) === telefono ||
    o.huella !== huellaHex(telefono) ||
    !(await puedeRecibirOpcionales(telefono, clinicId))
  ) {
    return cerrar("El destinatario ha cambiado o no se pueden enviar avisos opcionales.");
  }
  const { data: ocupacion, error: agenda } = await db
    .from("citas_generadas_v2")
    .select("*")
    .eq("id_clinica", clinicId)
    .lt("fecha", fin(o))
    .or(
      "fecha_fin.gt." +
        new Date(o.inicio).toISOString() +
        ",and(fecha_fin.is.null,fecha.gt." +
        new Date(Date.parse(o.inicio) - 3600000).toISOString() +
        ")"
    )
    .limit(100);
  if (agenda || !ocupacion || ocupacion.length >= 100) {
    return cerrar("No se pudo verificar la agenda de ClinicNova.");
  }
  if (
    ocupacion.some(
      (x) =>
        !["cancelada", "cancelled"].includes(x.estado?.toLowerCase()) &&
        (Number(x.id_trabajador) === Number(o.id_trabajador) ||
          limpiarTelefonoCandidato(x.telefono) === telefono ||
          (o.gabinete != null && String(x.id_gabinete) === o.gabinete))
    )
  ) {
    return cerrar("El intervalo ya está ocupado en ClinicNova.");
  }

  const candidato: Propuesta = {
    oferta: o.id,
    telefono,
    paciente: c.nombre_cliente,
    ...horas,
    profesional: o.id_trabajador,
    evento: c.id_googlecalendar || null,
  };
  try {
    const doctor = await profesional(clinicId, o.id_trabajador);
    await verificarCalendarioDoctor(
      clinicId,
      doctor,
      candidato.evento,
      horas.anterior,
      horas.anterior_fin,
      horas.inicio,
      fin(horas),
      clinica.zona
    );
  } catch (e) {
    return cerrar(e instanceof ErrorAgenda ? e.message : "No se pudo verificar el profesional y su calendario.");
  }
  const abierta = await isCustomer24hWindowOpen(telefono, clinica.phone);
  if (!abierta && plantilla.compatible === false) return cerrar("El hueco está libre. La plantilla requiere revisión.");
  if (!enviar) {
    return {
      disponible: true,
      plantilla: plantilla.detalle,
      detalle:
        "Hueco libre y citas verificadas. " +
        DateTime.fromISO(horas.anterior, { zone: clinica.zona }).toFormat("dd/MM HH:mm") +
        " → " +
        DateTime.fromISO(horas.inicio, { zone: clinica.zona }).toFormat("dd/MM HH:mm") +
        ". " +
        (abierta ? "Se intentarán botones interactivos." : "Se usará la plantilla de WhatsApp."),
    };
  }

  // El cambio condicional impide dos envíos por doble clic o peticiones concurrentes.
  const { data: ganadora, error: errorGanadora } = await db
    .from(tabla)
    .select("id")
    .eq("id_clinica", clinicId)
    .eq("origen", origen)
    .eq("inicio", o.inicio)
    .eq("estado", "aceptada")
    .maybeSingle();
  if (ganadora || errorGanadora) return cerrar("El hueco ya está adjudicado o no se pudo comprobar.");
  const { data: turno, error: bloqueo } = await db
    .from(tabla)
    .update({ estado: "preparada", calendario: null })
    .eq("id_clinica", clinicId)
    .eq("id", o.id)
    .eq("estado", "fallida")
    .eq("calendario", "revisar")
    .is("mensaje_id", null)
    .gt("vence", new Date().toISOString())
    .select("id")
    .maybeSingle();
  if (bloqueo || !turno) return cerrar("El reintento ya se ha procesado o la oferta ha caducado.");
  const ok = await enviarOferta(clinicId, clinica, candidato, async () => plantilla);
  return {
    ...cerrar(
      ok
        ? "Meta ha aceptado el envío. Falta confirmar la entrega."
        : "No se ha podido confirmar el envío. Actualiza la agenda antes de volver a intentarlo."
    ),
    enviado: ok,
  };
}
