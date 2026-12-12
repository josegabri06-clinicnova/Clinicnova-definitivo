import { NextRequest, NextResponse } from "next/server";
import { requireClinicUser, exigirDireccion, clinicaPermitida, authErrorResponse, AuthError } from "@/lib/server-auth";
import { provisionWhatsAppClient, syncTemplateStatuses } from "@/lib/whatsapp-service";

const corsHeaders = {
  // Solo la propia web (antes «*»: cualquier web podía llamar con el token de un usuario)
  "Access-Control-Allow-Origin": process.env.NEXT_PUBLIC_SITE_URL || "https://clinic-nova.com",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return NextResponse.json({}, { headers: corsHeaders });
}

/**
 * GET: Consulta estado de aprovisionamiento y sincroniza estados de plantillas
 * Uso: GET /api/whatsapp/provision?clientId=1
 */
export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;

  try {
    const user = await requireClinicUser(request);
    const clientId = clinicaPermitida(user, searchParams.get("clientId"));
    const statuses = await syncTemplateStatuses(clientId);
    return NextResponse.json({ success: true, clientId, statuses }, { headers: corsHeaders });
  } catch (error: any) {
    if (error instanceof AuthError) return authErrorResponse(error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500, headers: corsHeaders }
    );
  }
}

/**
 * POST: Ejecuta o reintenta el aprovisionamiento completo para un cliente
 * Body: { clientId: 1 }
 */
export async function POST(request: NextRequest) {
  try {
    const user = await requireClinicUser(request);
    exigirDireccion(user, request);
    const body = await request.json();
    const clientId = clinicaPermitida(user, body.clientId || body.client_id || body.id_clinica);

    const result = await provisionWhatsAppClient(clientId);

    return NextResponse.json(
      {
        success: result.success,
        result,
      },
      { headers: corsHeaders, status: result.success ? 200 : 400 }
    );
  } catch (error: any) {
    if (error instanceof AuthError) return authErrorResponse(error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500, headers: corsHeaders }
    );
  }
}
