import { limitarPorIp } from "@/lib/rate-limit";
import { NextRequest, NextResponse } from "next/server";
import { enlacesAntiguosPermitidos, firmarPortal } from "@/lib/enlaces-firmados";

/**
 * POST /api/citas/portal-token  { clinic, phone }
 * Convierte un enlace antiguo del portal (?clinic=…&phone=…) en un enlace secreto, solo
 * durante el periodo de gracia (ENLACES_ANTIGUOS_HASTA). Después, los enlaces antiguos dejan
 * de dar acceso a las citas y el paciente debe usar el que le llega por WhatsApp.
 */
export async function POST(request: NextRequest) {
  const limitado = await limitarPorIp(request, "portal-token", 10, 600);
  if (limitado) return limitado;
  const body = (await request.json().catch(() => ({}))) as { clinic?: unknown; phone?: unknown };
  const clinicId = Number(body.clinic);
  const telefono = String(body.phone || "").replace(/\D/g, "");
  if (!Number.isInteger(clinicId) || clinicId <= 0 || telefono.length < 9) {
    return NextResponse.json({ success: false, error: "Enlace no válido." }, { status: 400 });
  }
  if (!enlacesAntiguosPermitidos()) {
    return NextResponse.json({ success: false, caducado: true, error: "Este enlace ha caducado." }, { status: 410 });
  }
  // Token corto: el paciente recibirá uno nuevo con su próximo mensaje
  return NextResponse.json({ success: true, token: firmarPortal(clinicId, telefono, 14) });
}
