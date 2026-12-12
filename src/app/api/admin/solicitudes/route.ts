import { canalesDemo } from "@/lib/avisos-demo";
import { NextRequest } from "next/server";
import { requireClinicUser, getServiceClient, AuthError, authErrorResponse } from "@/lib/server-auth";
import { filtros, limite, validarCambio, type Filtro } from "@/lib/solicitudes-demo";

export const dynamic = "force-dynamic";
const campos = "id,nombre,creado_at,origen,fase,proxima_at,revision";
function respuesta(datos: unknown, status = 200) {
  return Response.json(datos, {status,headers:{"Cache-Control":"private, no-store"}});
}
async function verificar(req: NextRequest) {
  const user = await requireClinicUser(req);
  if (!user.isSuperAdmin) throw new AuthError("Solo para la dirección de ClinicNova.",403);
  return user;
}
const fallo = () => respuesta({error:"No se ha podido consultar o guardar la solicitud."},503);
export async function GET(req: NextRequest) {
  try {
    await verificar(req);
    const params = new URL(req.url).searchParams;
    if (params.get("resumen") === "1") {
      const consulta = () => getServiceClient().from("leads_web").select("id",{count:"exact",head:true});
      const [nuevas,vencidas] = await Promise.all([
        consulta().eq("fase","pendiente"),
        consulta().in("fase",["seguimiento","reservada","realizada"]).lte("proxima_at",new Date().toISOString()),
      ]);
      if (nuevas.error || vencidas.error || nuevas.count === null || vencidas.count === null) return fallo();
      return respuesta({pendientes:nuevas.count, vencidas:vencidas.count, canales:canalesDemo(process.env)});
    }
    if (params.has("id")) {
      const id = Number(params.get("id"));
      if (!Number.isSafeInteger(id) || id < 1) return respuesta({error:"Referencia no válida."},400);
      const {data,error} = await getServiceClient().from("leads_web")
        .select("email,telefono").eq("id",id).not("fase","in","(cerrada,excluida,ganada,perdida)").maybeSingle();
      if (error) return fallo();
      return data ? respuesta(data) : respuesta({error:"Contacto no disponible."},404);
    }
    const filtro = (params.get("filtro") ?? "abiertas") as Filtro;
    const pagina = Number(params.get("pagina") ?? 0);
    if (!filtros.includes(filtro) || !Number.isSafeInteger(pagina) || pagina < 0 || pagina > 100000)
      return respuesta({error:"Filtro no válido."},400);
    let query = getServiceClient().from("leads_web").select(campos,{count:"exact"});
    query = filtro === "comparativa" ? query.like("origen","comparativa/%")
      : filtro === "ads" ? query.like("origen","%/google\\_ads/%")
      : filtro === "revisar" ? query.in("fase",["seguimiento","reservada","realizada"]).lte("proxima_at",new Date().toISOString())
      : filtro === "abiertas" ? query.in("fase",["pendiente","seguimiento","reservada","realizada"])
      : query.eq("fase",filtro);
    const {data,count,error} = await query.order("proxima_at",{nullsFirst:true,ascending:true})
      .order("creado_at",{ascending:true}).order("id",{ascending:true})
      .range(pagina*limite,(pagina+1)*limite-1);
    if (error) return fallo();
    return respuesta({filas:data,total:count});
  } catch (e) {return authErrorResponse(e)}
}
export async function PATCH(req: NextRequest) {
  try {
    const user = await verificar(req);
    const body = await req.json().catch(()=>null);
    const cambio = validarCambio(body);
    if (!cambio) return respuesta({error:"Revisa el estado y la fecha futura en hora de Madrid."},400);
    const {data,error} = await getServiceClient().from("leads_web").update({
      ...cambio, revision:body.revision+1, actualizado_por:user.userId, actualizado_at:new Date().toISOString(),
    }).eq("id",body.id).eq("revision",body.revision).neq("fase","excluida").select("id").maybeSingle();
    if (error?.code === "23514" && ["ganada","perdida"].includes(cambio.fase))
      return respuesta({error:"Falta aplicar resultado-comercial.sql en Supabase para clasificar el cierre."},409);
    if (error) return fallo();
    return data ? respuesta({ok:true}) :
      respuesta({error:"Solicitud modificada, excluida o inexistente. Actualiza la lista."},409);
  } catch (e) {return authErrorResponse(e)}
}
