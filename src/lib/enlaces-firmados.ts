import { createHmac, timingSafeEqual } from "crypto";
import { BASE_ENLACES_PACIENTE } from "./enlaces-paciente";

/**
 * Enlaces secretos para pacientes (solo servidor).
 *
 * - Portal del paciente: `?t=<token>` firma la clínica y el teléfono del paciente. Sin token
 *   válido no se pueden ver ni gestionar citas (antes bastaba con poner ?clinic=1&phone=...).
 * - Enlaces de calendario de una cita: `k=<firma>` del ID de la cita (antes bastaba el ID).
 *
 * Periodo de gracia: los enlaces antiguos sin firma que ya tienen los pacientes en WhatsApp
 * siguen funcionando hasta ENLACES_ANTIGUOS_HASTA (por defecto, 31 de diciembre de 2026). Mientras
 * dure, cualquiera que sepa la clínica y un teléfono puede ver esas citas: conviene acortarlo.
 */

const DIAS_VALIDEZ_PORTAL = 180;

function secreto(): string {
  const s = process.env.PIN_TOKEN_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!s) throw new Error("Falta PIN_TOKEN_SECRET o SUPABASE_SERVICE_ROLE_KEY para firmar enlaces.");
  return s;
}

function firma(texto: string, bytes: number): Buffer {
  return createHmac("sha256", secreto()).update(texto).digest().subarray(0, bytes);
}

function igual(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Teléfono solo con dígitos y con prefijo 34 si es un móvil español de 9 cifras. */
export function telefonoCanonico(telefono: string | null | undefined): string {
  const d = String(telefono || "").replace(/\D/g, "");
  return d.length === 9 ? `34${d}` : d;
}

// ---------------------------------------------------------------------------
// Portal del paciente
// ---------------------------------------------------------------------------

export interface AccesoPortal {
  clinicId: number;
  telefono: string;
}

export function firmarPortal(clinicId: number, telefono: string, dias = DIAS_VALIDEZ_PORTAL): string {
  const exp = Math.floor(Date.now() / 1000) + dias * 86400;
  const cuerpo = Buffer.from(`${Number(clinicId)}.${telefonoCanonico(telefono)}.${exp}`).toString("base64url");
  return `${cuerpo}.${firma(`portal:${cuerpo}`, 16).toString("base64url")}`;
}

export function leerTokenPortal(token: string | null | undefined): AccesoPortal | null {
  if (!token || !token.includes(".")) return null;
  const [cuerpo, sig] = token.split(".");
  try {
    if (!igual(Buffer.from(sig || "", "base64url"), firma(`portal:${cuerpo}`, 16))) return null;
    const [c, tel, exp] = Buffer.from(cuerpo, "base64url").toString().split(".");
    if (!c || !tel || Number(exp) * 1000 < Date.now()) return null;
    return { clinicId: Number(c), telefono: tel };
  } catch {
    return null;
  }
}

/** ¿Se aceptan todavía los enlaces antiguos sin firma? */
export function enlacesAntiguosPermitidos(): boolean {
  const hasta = process.env.ENLACES_ANTIGUOS_HASTA || "2026-12-31T23:59:59+01:00";
  const t = new Date(hasta).getTime();
  return Number.isFinite(t) && Date.now() < t;
}

/** Sufijo para el botón URL de las plantillas (`https://clinic-nova.com/citas/portal{{1}}`). */
export function sufijoPortal(clinicId: number, telefono: string, opciones: { tab?: "citas" | "reservar"; nombre?: string } = {}): string {
  const p = new URLSearchParams({ t: firmarPortal(clinicId, telefono) });
  if (opciones.tab) p.set("tab", opciones.tab);
  const nombre = (opciones.nombre || "").trim();
  if (nombre && nombre !== "Paciente") p.set("name", nombre);
  return `?${p.toString()}`;
}

/** Enlace completo al Portal del Paciente para ese teléfono y esa clínica. */
export function urlPortal(clinicId: number, telefono: string, opciones: { tab?: "citas" | "reservar"; nombre?: string } = {}): string {
  return `${BASE_ENLACES_PACIENTE}/citas/portal${sufijoPortal(clinicId, telefono, opciones)}`;
}

/** Lee el acceso al portal de la cabecera x-portal-token (o del parámetro t). */
export function accesoPortalDesdePeticion(request: Request): AccesoPortal | null {
  const cabecera = request.headers.get("x-portal-token");
  if (cabecera) return leerTokenPortal(cabecera);
  const t = new URL(request.url).searchParams.get("t");
  return leerTokenPortal(t);
}

/** ¿El teléfono de la cita es el del token? (compara los 9 últimos dígitos) */
export function mismoTelefono(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = String(a || "").replace(/\D/g, "");
  const y = String(b || "").replace(/\D/g, "");
  return x.length >= 9 && y.length >= 9 && x.slice(-9) === y.slice(-9);
}

// ---------------------------------------------------------------------------
// Enlaces de calendario de una cita
// ---------------------------------------------------------------------------

export function firmarCita(idCita: string | number): string {
  return firma(`cita:${idCita}`, 12).toString("base64url");
}

export function citaFirmaValida(idCita: string | number | null | undefined, k: string | null | undefined): boolean {
  if (idCita === null || idCita === undefined || idCita === "") return false;
  if (!k) return enlacesAntiguosPermitidos();
  try {
    return igual(Buffer.from(k, "base64url"), firma(`cita:${idCita}`, 12));
  } catch {
    return false;
  }
}
