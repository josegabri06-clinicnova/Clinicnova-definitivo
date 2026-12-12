import { NextRequest } from "next/server";
import { requireClinicUser, exigirDireccion, authErrorResponse } from "@/lib/server-auth";
import { revisarOferta } from "@/lib/slot-recovery";
import { writeAudit } from "@/lib/audit";

async function comprobar(request: NextRequest, enviar: boolean) {
  try {
    const user = await requireClinicUser(request);
    if (enviar) exigirDireccion(user, request);
    const valores = enviar ? await request.json().catch(() => null) : Object.fromEntries(new URL(request.url).searchParams);
    const origen = Number(valores?.origen);
    const destino = Number(valores?.destino);
    if (![origen, destino].every(n => Number.isSafeInteger(n) && n > 0) || origen === destino ||
        (enviar && valores?.confirmar !== true))
      return Response.json({ error: "Selecciona la oferta y confirma el envío." }, { status: 400 });
    const resultado = await revisarOferta(user.clinicId, origen, destino, enviar);
    if (enviar) await writeAudit(request, user, {
      accion: "reintentar_adelanto", entidad: "citas_generadas_v2", entidadId: origen,
      detalle: { destino, aceptadoPorMeta: "enviado" in resultado && resultado.enviado === true },
    });
    return Response.json(resultado, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) { return authErrorResponse(e); }
}

export const GET = (request: NextRequest) => comprobar(request, false);
export const POST = (request: NextRequest) => comprobar(request, true);
