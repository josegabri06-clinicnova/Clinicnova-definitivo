import { DateTime } from "luxon";

/**
 * Política de recordatorios de ClinicNova
 * ---------------------------------------
 * - El cron diario (/api/cron/reminders, ~09:00 hora de Madrid) envía el recordatorio
 *   con botón de confirmar asistencia a todas las citas del DÍA SIGUIENTE.
 * - Si la cita se reserva para HOY o MAÑANA, ese cron ya no llega a tiempo (o llegaría
 *   pocas horas después de reservar). En ese caso el propio mensaje de la reserva hace de
 *   recordatorio: lleva todos los datos y, si la cita está «Pendiente», los botones para
 *   confirmar. La cita se marca como «recordatorio enviado» para no duplicar mensajes.
 */

export const ZONA_CLINICA = process.env.CLINIC_TIMEZONE || "Europe/Madrid";

function toDateTime(fechaCita: string | DateTime, tz: string): DateTime | null {
  const dt = typeof fechaCita === "string" ? DateTime.fromISO(fechaCita, { zone: tz }) : fechaCita.setZone(tz);
  return dt.isValid ? dt : null;
}

/** Días naturales entre hoy y el día de la cita (0 = hoy, 1 = mañana, -1 = ayer). */
export function diasHastaCita(fechaCita: string | DateTime, tz = ZONA_CLINICA, ahora = DateTime.now()): number | null {
  const dt = toDateTime(fechaCita, tz);
  if (!dt) return null;
  const hoy = ahora.setZone(tz).startOf("day");
  return Math.round(dt.startOf("day").diff(hoy, "days").days);
}

/**
 * true si la cita es hoy o mañana: el cron de recordatorios ya no la va a cubrir bien,
 * así que el mensaje de la reserva cuenta como recordatorio.
 */
export function reservaHaceDeRecordatorio(fechaCita: string | DateTime, tz = ZONA_CLINICA, ahora = DateTime.now()): boolean {
  const dias = diasHastaCita(fechaCita, tz, ahora);
  return dias !== null && dias <= 1;
}

/** "hoy", "mañana" o "" (para el resto de días). */
export function etiquetaDiaRelativo(fechaCita: string | DateTime, tz = ZONA_CLINICA, ahora = DateTime.now()): string {
  const dias = diasHastaCita(fechaCita, tz, ahora);
  if (dias === 0) return "hoy";
  if (dias === 1) return "mañana";
  return "";
}

/** "jueves 10 de diciembre" o, si es hoy/mañana, "mañana, jueves 10 de diciembre". */
export function fechaCitaLegible(fechaCita: string | DateTime, tz = ZONA_CLINICA, ahora = DateTime.now()): string {
  const dt = toDateTime(fechaCita, tz);
  if (!dt) return typeof fechaCita === "string" ? fechaCita : "";
  const larga = dt.setLocale("es").toFormat("cccc d 'de' MMMM");
  const relativo = etiquetaDiaRelativo(dt, tz, ahora);
  return relativo ? `${relativo}, ${larga}` : larga;
}

/** Añade las marcas de recordatorio enviado a las notas sin duplicarlas. */
export function notasConRecordatorioEnviado(notas?: string | null): string {
  const actuales = String(notas || "");
  if (actuales.includes("[24h_sent]")) return actuales;
  return actuales ? `${actuales} | [24h_sent]` : "[24h_sent]";
}
