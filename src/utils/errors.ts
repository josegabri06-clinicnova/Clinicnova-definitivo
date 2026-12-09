export function errorMessage(e: unknown, fallback = 'Ha ocurrido un error.'): string {
  if (e instanceof Error && e.message) return e.message;
  if (typeof e === 'string' && e) return e;
  return fallback;
}
