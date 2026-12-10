import { getServiceClient, getRequestIp } from "./server-auth";

/**
 * Límite de peticiones por IP (o por clave) para las rutas públicas.
 *
 * Usa la función SQL `clinicnova_rate_limit` (migración 20261210_seguridad_rls.sql), así el
 * contador es común a todas las instancias de Vercel. Si la migración aún no se ha ejecutado,
 * se usa un contador en memoria de la instancia (más débil, pero algo es algo).
 */

const memoria = new Map<string, { n: number; hasta: number }>();

function limiteEnMemoria(clave: string, max: number, ventanaSeg: number): boolean {
  const ahora = Date.now();
  const actual = memoria.get(clave);
  if (!actual || actual.hasta < ahora) {
    memoria.set(clave, { n: 1, hasta: ahora + ventanaSeg * 1000 });
    if (memoria.size > 5000) {
      for (const [k, v] of memoria) if (v.hasta < ahora) memoria.delete(k);
    }
    return true;
  }
  actual.n += 1;
  return actual.n <= max;
}

/** true si la petición puede seguir; false si ha superado el límite. Nunca lanza. */
export async function dentroDelLimite(clave: string, max: number, ventanaSeg: number): Promise<boolean> {
  try {
    const { data, error } = await getServiceClient().rpc("clinicnova_rate_limit", {
      p_clave: clave.slice(0, 200),
      p_max: max,
      p_ventana_seg: ventanaSeg,
    });
    if (!error && typeof data === "boolean") return data;
  } catch {
    // se usa el contador en memoria
  }
  return limiteEnMemoria(clave, max, ventanaSeg);
}

/** Aplica el límite por IP a una ruta. Devuelve una respuesta 429 si se supera, o null si puede seguir. */
export async function limitarPorIp(
  request: Request,
  ruta: string,
  max: number,
  ventanaSeg: number,
): Promise<Response | null> {
  const ok = await dentroDelLimite(`${ruta}:${getRequestIp(request)}`, max, ventanaSeg);
  if (ok) return null;
  return Response.json(
    { success: false, error: "Demasiadas peticiones. Espera unos minutos e inténtalo de nuevo." },
    { status: 429, headers: { "Retry-After": String(ventanaSeg) } },
  );
}
