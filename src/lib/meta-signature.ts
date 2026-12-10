import { createHmac, timingSafeEqual } from "crypto";

/**
 * Firma X-Hub-Signature-256 que Meta añade a los webhooks de WhatsApp y a las peticiones del
 * endpoint de WhatsApp Flows (HMAC-SHA256 del cuerpo con el App Secret).
 *
 * Se exige por defecto. Solo si hiciera falta desactivarla temporalmente (p. ej. al cambiar de
 * app de Meta), poner META_WEBHOOK_ENFORCE_SIGNATURE=false en Vercel.
 */
export function firmaMetaValida(rawBody: string, signatureHeader: string | null): boolean {
  const appSecret = process.env.META_APP_SECRET;
  if (!appSecret || !signatureHeader?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest();
  let received: Buffer;
  try {
    received = Buffer.from(signatureHeader.slice(7), "hex");
  } catch {
    return false;
  }
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export function exigirFirmaMeta(): boolean {
  return process.env.META_WEBHOOK_ENFORCE_SIGNATURE !== "false";
}

/** Compara dos secretos en tiempo constante. */
export function secretoIgual(recibido: string | null | undefined, esperado: string | null | undefined): boolean {
  if (!recibido || !esperado) return false;
  const a = createHmac("sha256", "cmp").update(recibido).digest();
  const b = createHmac("sha256", "cmp").update(esperado).digest();
  return timingSafeEqual(a, b);
}
