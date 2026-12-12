import { canalesDemo, avisarDemo } from "@/lib/avisos-demo";
import { after, NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/server-auth";
import { origenDemo } from "@/lib/origen-demo";
import { LEGAL } from "@/lib/legal-info";
import { limitarPorIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Solicitudes de demo del formulario de la web (antes el formulario llamaba a esta ruta, que no
 * existía: la solicitud se perdía y aun así se le decía al visitante que se había recibido).
 * Guarda la solicitud en `leads_web` con la versión de la política de privacidad que se mostró.
 */
export async function POST(request: NextRequest) {
  const limitado = await limitarPorIp(request, "leads", 5, 600);
  if (limitado) return limitado;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ success: false, error: "Solicitud no válida." }, { status: 400 });
  }
  // Campo trampa para bots: las personas no lo ven ni lo rellenan.
  if (body.website) return NextResponse.json({ success: true });

  const nombre = String(body.name || "").trim().slice(0, 120);
  const email = String(body.email || "").trim().toLowerCase().slice(0, 160);
  const telefono = String(body.phone || "").replace(/[^\d+ ]/g, "").trim().slice(0, 25);
  const aceptaPrivacidad = body.privacy === true;

  if (!nombre || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || telefono.replace(/\D/g, "").length < 9) {
    return NextResponse.json({ success: false, error: "Revisa el nombre, el email y el teléfono." }, { status: 400 });
  }
  if (!aceptaPrivacidad) {
    return NextResponse.json({ success: false, error: "Debes leer la información de privacidad." }, { status: 400 });
  }

  const { error } = await getServiceClient().from("leads_web").insert({
    nombre,
    email,
    telefono,
    origen: body.origen === "home_demo" ? "home_demo" : origenDemo(body.page, body.source, body.campaign),
    version_privacidad: LEGAL.version,
  });
  if (error) {
    console.error("[Leads] No se pudo guardar la solicitud:", error.message);
    return NextResponse.json(
      { success: false, error: `No hemos podido registrar tu solicitud. Escríbenos a ${LEGAL.email}.` },
      { status: 500 }
    );
  }
  const canales = canalesDemo(process.env);
  if (canales.email || canales.whatsapp) {
    // Un aviso fallido nunca debe pedir al visitante que duplique una solicitud ya guardada.
    try { after(() => avisarDemo(process.env)); }
    catch { console.error("[Avisos demo] No se pudo programar el aviso"); }
  }
  return NextResponse.json({ success: true });
}
