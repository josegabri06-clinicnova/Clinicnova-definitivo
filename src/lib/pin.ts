import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto";

/**
 * PIN de acceso rápido (Director General y doctores) en el terminal compartido de la clínica.
 *
 * - Los PIN se guardan cifrados (scrypt + sal), nunca en claro, y la API nunca los devuelve.
 * - Tras MAX_INTENTOS fallos seguidos, el perfil queda bloqueado BLOQUEO_MINUTOS.
 * - Al entrar con PIN, el servidor firma un token de perfil (HMAC) que las acciones de
 *   dirección (gestionar el equipo y sus PIN) exigen en la cabecera `x-profile-token`.
 */

import { PIN_RE, motivoPinDebil } from "@/utils/pin-rules";
export { PIN_RE, motivoPinDebil };

export const MAX_INTENTOS = 5;
export const BLOQUEO_MINUTOS = 5;
const TOKEN_HORAS = 12;

export function generarPinSeguro(): string {
  for (;;) {
    const pin = String(randomBytes(2).readUInt16BE(0) % 10000).padStart(4, "0");
    if (!motivoPinDebil(pin)) return pin;
  }
}

export function cifrarPin(pin: string): string {
  const sal = randomBytes(16).toString("base64url");
  const hash = scryptSync(pin, sal, 32).toString("base64url");
  return `s1$${sal}$${hash}`;
}

export function comprobarPin(pin: string, guardado: string | null | undefined): boolean {
  if (!guardado || !PIN_RE.test(pin)) return false;
  const [version, sal, hash] = guardado.split("$");
  if (version !== "s1" || !sal || !hash) return false;
  const esperado = Buffer.from(hash, "base64url");
  const calculado = scryptSync(pin, sal, esperado.length);
  return esperado.length === calculado.length && timingSafeEqual(esperado, calculado);
}

export interface EstadoPin {
  hash?: string | null;
  intentos?: number;
  bloqueado_hasta?: string | null;
  actualizado_at?: string | null;
}

/** Minutos que quedan de bloqueo (0 si no está bloqueado). */
export function minutosBloqueo(estado: EstadoPin | null | undefined): number {
  if (!estado?.bloqueado_hasta) return 0;
  const ms = new Date(estado.bloqueado_hasta).getTime() - Date.now();
  return ms > 0 ? Math.ceil(ms / 60000) : 0;
}

/** Estado tras un intento fallido (bloquea al llegar a MAX_INTENTOS). */
export function registrarFallo(estado: EstadoPin | null | undefined): EstadoPin & { quedan: number } {
  const previos = minutosBloqueo(estado) === 0 && estado?.bloqueado_hasta ? 0 : estado?.intentos || 0;
  const intentos = previos + 1;
  if (intentos >= MAX_INTENTOS) {
    return {
      ...estado,
      intentos: 0,
      bloqueado_hasta: new Date(Date.now() + BLOQUEO_MINUTOS * 60000).toISOString(),
      quedan: 0,
    };
  }
  return { ...estado, intentos, bloqueado_hasta: null, quedan: MAX_INTENTOS - intentos };
}

// ---------------------------------------------------------------------------
// Token de perfil firmado
// ---------------------------------------------------------------------------

export interface PerfilFirmado {
  uid: string;
  clinica: number;
  tipo: "admin" | "doctor";
  id: number;
  exp: number;
}

function secreto(): string {
  const s = process.env.PIN_TOKEN_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!s) throw new Error("Falta PIN_TOKEN_SECRET o SUPABASE_SERVICE_ROLE_KEY para firmar el perfil.");
  return s;
}

export function firmarPerfil(datos: Omit<PerfilFirmado, "exp">): string {
  const payload: PerfilFirmado = { ...datos, exp: Date.now() + TOKEN_HORAS * 3600 * 1000 };
  const cuerpo = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const firma = createHmac("sha256", secreto()).update(cuerpo).digest("base64url");
  return `${cuerpo}.${firma}`;
}

export function leerPerfil(token: string | null | undefined, uid: string, clinica: number): PerfilFirmado | null {
  if (!token || !token.includes(".")) return null;
  const [cuerpo, firma] = token.split(".");
  const esperada = createHmac("sha256", secreto()).update(cuerpo).digest();
  const recibida = Buffer.from(firma || "", "base64url");
  if (recibida.length !== esperada.length || !timingSafeEqual(recibida, esperada)) return null;
  try {
    const p = JSON.parse(Buffer.from(cuerpo, "base64url").toString()) as PerfilFirmado;
    if (p.exp < Date.now() || p.uid !== uid || Number(p.clinica) !== Number(clinica)) return null;
    return p;
  } catch {
    return null;
  }
}
