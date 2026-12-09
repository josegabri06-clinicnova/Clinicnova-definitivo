/** Reglas de PIN compartidas por el navegador y el servidor (sin dependencias de Node). */
export const PIN_RE = /^\d{4}$/;

/** Devuelve un motivo si el PIN es demasiado fácil de adivinar; null si vale. */
export function motivoPinDebil(pin: string): string | null {
  if (!PIN_RE.test(pin)) return 'El PIN debe tener exactamente 4 números.';
  if (/^(\d)\1{3}$/.test(pin)) return 'No uses el mismo número cuatro veces (como 0000 o 1111).';
  if ('0123456789'.includes(pin) || '9876543210'.includes(pin)) return 'No uses números seguidos (como 1234 o 4321).';
  if (/^(\d\d)\1$/.test(pin)) return 'No repitas la misma pareja (como 1212).';
  return null;
}
