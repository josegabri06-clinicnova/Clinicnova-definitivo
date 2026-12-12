/**
 * Se ejecuta una vez al arrancar cada instancia del servidor.
 *
 * Enmascara los números de teléfono (cualquier secuencia de 9 o más cifras) en todo lo que el
 * servidor escribe en los registros de Vercel: los registros no deben contener datos personales
 * de pacientes (RGPD, minimización). Se conservan las 3 últimas cifras para poder depurar.
 */

const CIFRAS = /(\d{6,})(\d{3})/g;

function enmascarar(valor: unknown, profundidad = 0): unknown {
  if (typeof valor === "string") return valor.replace(CIFRAS, (_m, _a, fin) => `***${fin}`);
  if (typeof valor === "number" && Number.isInteger(valor) && Math.abs(valor) >= 1e8) {
    return `***${String(valor).slice(-3)}`;
  }
  if (valor instanceof Error) {
    const copia = new Error(String(enmascarar(valor.message)));
    copia.name = valor.name;
    copia.stack = valor.stack ? String(enmascarar(valor.stack)) : undefined;
    return copia;
  }
  if (valor && typeof valor === "object" && profundidad < 4) {
    if (Array.isArray(valor)) return valor.slice(0, 50).map((v) => enmascarar(v, profundidad + 1));
    const salida: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(valor as Record<string, unknown>).slice(0, 100)) {
      salida[k] = enmascarar(v, profundidad + 1);
    }
    return salida;
  }
  return valor;
}

export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const metodos = ["log", "info", "warn", "error", "debug"] as const;
  for (const metodo of metodos) {
    const original = console[metodo].bind(console);
    console[metodo] = (...args: unknown[]) => {
      try {
        original(...args.map((a) => enmascarar(a)));
      } catch {
        original(...args);
      }
    };
  }
}
