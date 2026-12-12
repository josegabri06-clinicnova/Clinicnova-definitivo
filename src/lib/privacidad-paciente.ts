import { getServiceClient } from "./server-auth";

/**
 * Privacidad del paciente en WhatsApp:
 * - Aviso de primera capa (art. 13 RGPD) y de que habla con un asistente automático (art. 50.1 del
 *   Reglamento de IA, aplicable desde el 2 de agosto de 2026) la primera vez que escribe a una clínica.
 * - Baja de comunicaciones no imprescindibles («BAJA»): recordatorios de revisión y solicitudes de
 *   reseña (art. 21 LSSI-CE y política de WhatsApp Business sobre opt-out).
 * - Derivación a una persona («RECEPCIÓN»).
 *
 * Tabla: pacientes_comunicaciones (migración 20261210_privacidad_pacientes.sql).
 * Si la tabla aún no existe, nada se rompe: el aviso se envía como mucho una vez por arranque
 * del servidor y los envíos opcionales se BLOQUEAN (no se puede comprobar la baja).
 */

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://clinic-nova.com";
export const URL_PRIVACIDAD_PACIENTES = `${SITE.replace(/\/$/, "")}/privacidad-pacientes`;

const TABLA = "pacientes_comunicaciones";
const avisadosEnMemoria = new Set<string>();

export function normalizarTelefono(phone: string): string {
  const d = String(phone || "").replace(/\D/g, "");
  return d.length === 9 ? `34${d}` : d;
}

function quitarAcentos(t: string) {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** «BAJA», «STOP», «no quiero recibir más mensajes»... Mensajes cortos para no confundir con anular una cita. */
export function esPeticionBaja(texto: string): boolean {
  const t = quitarAcentos(String(texto || "").toLowerCase()).replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
  if (!t || t.length > 60) return false;
  return (
    /^(baja|stop|unsubscribe|darme de baja|dame de baja|baja mensajes|baja de mensajes|no mas mensajes)$/.test(t) ||
    /no quiero recibir (mas )?(mensajes|whatsapps|publicidad|avisos)/.test(t)
  );
}

/** «ALTA» para volver a recibir los mensajes opcionales. */
export function esPeticionAlta(texto: string): boolean {
  const t = quitarAcentos(String(texto || "").toLowerCase()).trim();
  return /^(alta|start|reactivar mensajes)$/.test(t);
}

/** «RECEPCIÓN», «hablar con una persona», «agente», «humano». */
export function esPeticionPersona(texto: string): boolean {
  const t = quitarAcentos(String(texto || "").toLowerCase()).trim();
  if (!t || t.length > 80) return false;
  return (
    /^(recepcion|persona|humano|agente|operador)$/.test(t) ||
    /(hablar|habla|contactar) con (una |un )?(persona|humano|recepcion|alguien|agente)/.test(t)
  );
}

interface FilaComunicaciones {
  aviso_privacidad_at: string | null;
  baja_comercial_at: string | null;
}

async function leerFila(telefono: string, idClinica: number): Promise<{ fila: FilaComunicaciones | null; ok: boolean }> {
  try {
    const { data, error } = await getServiceClient()
      .from(TABLA)
      .select("aviso_privacidad_at, baja_comercial_at")
      .eq("telefono", normalizarTelefono(telefono))
      .eq("id_clinica", idClinica)
      .maybeSingle();
    if (error) return { fila: null, ok: false };
    return { fila: (data as FilaComunicaciones) || null, ok: true };
  } catch {
    return { fila: null, ok: false };
  }
}

async function guardar(telefono: string, idClinica: number, cambios: Partial<FilaComunicaciones>) {
  try {
    const { error } = await getServiceClient()
      .from(TABLA)
      .upsert(
        { telefono: normalizarTelefono(telefono), id_clinica: idClinica, ...cambios, actualizado_at: new Date().toISOString() },
        { onConflict: "telefono,id_clinica" }
      );
    if (error) console.warn("[Privacidad] No se pudo guardar la preferencia:", error.message);
    return !error;
  } catch (err) {
    console.warn("[Privacidad] No se pudo guardar la preferencia:", err);
    return false;
  }
}

/**
 * Devuelve el texto del aviso si es la primera vez que este teléfono escribe a esta clínica, y lo marca
 * como enviado. Devuelve null si ya se avisó.
 */
export async function avisoPrimerContacto(telefono: string, idClinica: number, nombreClinica: string): Promise<string | null> {
  const clave = `${idClinica}:${normalizarTelefono(telefono)}`;
  if (avisadosEnMemoria.has(clave)) return null;
  const { fila, ok } = await leerFila(telefono, idClinica);
  if (ok && fila?.aviso_privacidad_at) {
    avisadosEnMemoria.add(clave);
    return null;
  }
  avisadosEnMemoria.add(clave);
  await guardar(telefono, idClinica, { aviso_privacidad_at: new Date().toISOString() });
  return textoAvisoPrivacidad(nombreClinica);
}

export function textoAvisoPrivacidad(nombreClinica: string): string {
  return (
    `ℹ️ Le atiende el *asistente automático* de *${nombreClinica}*. ` +
    `${nombreClinica} trata sus datos para gestionar sus citas y su atención. ` +
    `Puede ejercer sus derechos ante la clínica. Más información: ${URL_PRIVACIDAD_PACIENTES}\n\n` +
    `Escriba *RECEPCIÓN* para hablar con una persona o *BAJA* para no recibir mensajes que no sean de sus citas.`
  );
}

export async function registrarBaja(telefono: string, idClinica: number) {
  return guardar(telefono, idClinica, { baja_comercial_at: new Date().toISOString() });
}

export async function registrarAlta(telefono: string, idClinica: number) {
  return guardar(telefono, idClinica, { baja_comercial_at: null });
}

/**
 * ¿Se le pueden enviar mensajes no imprescindibles (revisión periódica, reseña)?
 * Si no se puede comprobar (tabla inexistente o error), NO se envía: ante la duda, no molestar.
 */
export async function puedeRecibirOpcionales(telefono: string, idClinica: number): Promise<boolean> {
  const { fila, ok } = await leerFila(telefono, idClinica);
  if (!ok) return false;
  return !fila?.baja_comercial_at;
}

/** Pie que se añade a los mensajes opcionales para que el paciente pueda darse de baja en cada uno. */
export const PIE_BAJA = "\n\n_Si no quiere recibir más mensajes de este tipo, responda BAJA._";
