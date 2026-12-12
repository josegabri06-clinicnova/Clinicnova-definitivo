import type { NextRequest } from "next/server";
import { DateTime } from "luxon";
import { AuthError, authErrorResponse, exigirDireccion, getServiceClient, requireClinicUser } from "@/lib/server-auth";
import { medirAgenda, type Cita, type Oferta } from "@/lib/impacto-agenda";

export const dynamic = "force-dynamic";

// Una respuesta truncada nunca debe parecer un mes con poca actividad.
async function paginas<T>(leer: (desde: number, hasta: number) =>
  PromiseLike<{ data: T[] | null; error: unknown; count: number | null }>) {
  const filas: T[] = [];
  let total: number | undefined;
  do {
    const { data, error, count } = await leer(filas.length, filas.length + 499);
    if (error || !data || count === null || (total !== undefined && count !== total) ||
        (!data.length && filas.length < count)) throw new Error("Lectura incompleta");
    total = count;
    filas.push(...data);
  } while (filas.length < total);
  return filas;
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireClinicUser(request);
    exigirDireccion(user, request, "Entra con el PIN de Dirección para consultar la rentabilidad.");
    const mes = request.nextUrl.searchParams.get("mes") || "";
    if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(mes)) throw new AuthError("Selecciona un mes válido.", 400);
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Sin acceso al informe");
    const db = getServiceClient();
    const id = user.clinicId;
    const config = await db.from("clinicas").select("timezone").eq("id_clinica", id).single();
    if (config.error && config.error.code !== "42703") throw config.error;
    const zona = config.data?.timezone || "Europe/Madrid";
    const mesLocal = DateTime.fromISO(mes + "-01", { zone: zona });
    if (!mesLocal.isValid) throw new Error("Zona de agenda desconocida");
    // Margen para ambas representaciones de fecha. El corte exacto se aplica en hora local.
    const desde = mesLocal.minus({ days: 1 }).toUTC().toISO()!;
    const hasta = mesLocal.plus({ months: 1, days: 1 }).toUTC().toISO()!;
    const [citas, ofertas] = await Promise.all([
      paginas<Cita>((a,b) => db.from("citas_generadas_v2")
        .select("id_cita,id_trabajador,fecha,fecha_fin,estado", { count: "exact" })
        .eq("id_clinica", id).gte("fecha", desde).lt("fecha", hasta).order("id_cita").range(a,b)),
      paginas<Oferta>((a,b) => db.from("ofertas_adelanto")
        .select("origen,destino,id_trabajador,inicio,fin,anterior,anterior_fin,estado", { count: "exact" })
        .eq("id_clinica", id).eq("estado","aceptada").gte("inicio", desde).lt("inicio", hasta).order("id").range(a,b)),
    ]);
    return Response.json({ mes, zona, ...medirAgenda(citas, ofertas, mes, zona) },
      { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return authErrorResponse(error instanceof AuthError ? error :
      new AuthError("No se pudo completar el informe. Comprueba la configuración de adelantos y vuelve a intentarlo.", 503));
  }
}
