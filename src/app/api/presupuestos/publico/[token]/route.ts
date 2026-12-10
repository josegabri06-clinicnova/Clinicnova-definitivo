import { limitarPorIp } from "@/lib/rate-limit";
import { NextRequest, NextResponse } from "next/server";
import { getServiceClient, getRequestIp } from "@/lib/server-auth";
import { writeAudit } from "@/lib/audit";
import { getClinicByPhoneOrId } from "@/lib/supabase";
import { enviarAceptacionWhatsApp, urlReservaTrasAceptar, type Presupuesto } from "@/lib/presupuestos";

export const dynamic = "force-dynamic";

const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

function estaCaducado(p: { valido_hasta: string | null }): boolean {
  if (!p.valido_hasta) return false;
  const hoy = new Date().toISOString().slice(0, 10);
  return p.valido_hasta < hoy;
}

/** Vista pública para el paciente (solo los campos que puede ver). Marca el presupuesto como visto. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const limitado = await limitarPorIp(request, "presupuesto-ver", 40, 600);
  if (limitado) return limitado;
  const { token } = await params;
  if (!TOKEN_RE.test(token)) return NextResponse.json({ success: false, error: "Enlace no válido." }, { status: 404 });

  const db = getServiceClient();
  const { data: p } = await db.from("presupuestos").select("*").eq("token", token).maybeSingle();
  if (!p || p.estado === "borrador") return NextResponse.json({ success: false, error: "Presupuesto no encontrado." }, { status: 404 });

  let estado = p.estado;
  const now = new Date().toISOString();
  const vistaPrevia = new URL(request.url).searchParams.get("vista_previa") === "1";
  if ((estado === "enviado" || estado === "visto") && estaCaducado(p)) {
    estado = "caducado";
    await db.from("presupuestos").update({ estado, proximo_recordatorio_at: null, updated_at: now }).eq("id", p.id);
  } else if (estado === "enviado" && !vistaPrevia) {
    estado = "visto";
    await db.from("presupuestos").update({ estado, visto_at: now, updated_at: now }).eq("id", p.id);
    await writeAudit(request, { clinicId: p.id_clinica }, { accion: "presupuesto_visto_por_paciente", entidad: "presupuesto", entidadId: p.id });
  }

  const clinic = (await getClinicByPhoneOrId(p.id_clinica)) as unknown as Record<string, string | null | undefined>;
  const telefonoClinica = String(clinic.whatsapp_display_phone_number || clinic.telefono || "").replace(/\D/g, "");

  return NextResponse.json(
    {
      success: true,
      presupuesto: {
        numero: p.numero,
        titulo: p.titulo,
        paciente_nombre: p.paciente_nombre,
        doctor_nombre: p.doctor_nombre,
        lineas: p.lineas,
        subtotal: p.subtotal,
        descuento_total: p.descuento_total,
        total: p.total,
        financiacion_texto: p.financiacion_texto,
        notas_paciente: p.notas_paciente,
        estado,
        valido_hasta: p.valido_hasta,
        created_at: p.created_at,
        respondido_at: p.respondido_at,
      },
      reservar_url: estado === "aceptado" ? urlReservaTrasAceptar(p) : null,
      clinica: {
        nombre: clinic.nombre_clinica,
        direccion: clinic.direccion || null,
        ciudad: clinic.ciudad || null,
        whatsapp: telefonoClinica || null,
      },
    },
    { headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } }
  );
}

/** El paciente acepta o rechaza. Aceptar exige escribir su nombre completo y marcar la conformidad. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const limitado = await limitarPorIp(request, "presupuesto-responder", 10, 600);
  if (limitado) return limitado;
  const { token } = await params;
  if (!TOKEN_RE.test(token)) return NextResponse.json({ success: false, error: "Enlace no válido." }, { status: 404 });

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { body = {}; }
  const accion = body.accion;
  if (accion !== "aceptar" && accion !== "rechazar") {
    return NextResponse.json({ success: false, error: "Acción no válida." }, { status: 400 });
  }

  const db = getServiceClient();
  const { data: p } = await db.from("presupuestos").select("*").eq("token", token).maybeSingle();
  if (!p || p.estado === "borrador") return NextResponse.json({ success: false, error: "Presupuesto no encontrado." }, { status: 404 });
  if (!["enviado", "visto"].includes(p.estado)) {
    return NextResponse.json({ success: false, error: `Este presupuesto ya está ${p.estado}.` }, { status: 409 });
  }
  if (estaCaducado(p)) {
    return NextResponse.json({ success: false, error: "Este presupuesto ha caducado. Escríbenos y te enviamos uno actualizado." }, { status: 409 });
  }

  const now = new Date().toISOString();
  const update: Record<string, unknown> = {
    respondido_at: now,
    proximo_recordatorio_at: null,
    aceptacion_ip: getRequestIp(request),
    aceptacion_user_agent: request.headers.get("user-agent")?.slice(0, 300) || null,
    updated_at: now,
  };

  if (accion === "aceptar") {
    const nombre = String(body.nombre || "").trim().replace(/\s+/g, " ").slice(0, 120);
    if (nombre.length < 5 || !nombre.includes(" ")) {
      return NextResponse.json({ success: false, error: "Escribe tu nombre y apellidos para aceptar." }, { status: 400 });
    }
    if (!body.conformidad) {
      return NextResponse.json({ success: false, error: "Debes marcar la casilla de conformidad." }, { status: 400 });
    }
    update.estado = "aceptado";
    update.aceptacion_nombre = nombre;
  } else {
    update.estado = "rechazado";
    update.motivo_rechazo = body.motivo ? String(body.motivo).slice(0, 500) : null;
  }

  // Actualización condicionada al estado para evitar dobles respuestas simultáneas
  const { data: updated, error } = await db
    .from("presupuestos")
    .update(update)
    .eq("id", p.id)
    .in("estado", ["enviado", "visto"])
    .select("*")
    .maybeSingle();
  if (error || !updated) {
    return NextResponse.json({ success: false, error: "No se pudo registrar tu respuesta. Inténtalo de nuevo." }, { status: 409 });
  }

  await writeAudit(request, { clinicId: p.id_clinica }, {
    accion: accion === "aceptar" ? "presupuesto_aceptado_por_paciente" : "presupuesto_rechazado_por_paciente",
    entidad: "presupuesto",
    entidadId: p.id,
    detalle: { numero: p.numero, total: p.total, nombre_firmante: update.aceptacion_nombre ?? null },
  });

  // Tras aceptar: WhatsApp de agradecimiento con lo aceptado y el botón para reservar la primera sesión
  if (accion === "aceptar") {
    try {
      await enviarAceptacionWhatsApp(updated as Presupuesto);
    } catch (e) {
      console.warn("[Presupuesto público] No se pudo enviar el WhatsApp de aceptación:", e);
    }
  }

  return NextResponse.json({
    success: true,
    estado: update.estado,
    reservar_url: accion === "aceptar" ? urlReservaTrasAceptar(p) : null,
  });
}
