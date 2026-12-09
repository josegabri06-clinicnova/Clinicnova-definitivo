import { NextRequest, NextResponse } from "next/server";
import { requireClinicUser, getServiceClient, authErrorResponse } from "@/lib/server-auth";
import { writeAudit } from "@/lib/audit";
import { calcularTotales, generarToken, enviarPresupuestoWhatsApp, calcularProximoRecordatorio, Presupuesto } from "@/lib/presupuestos";

export const dynamic = "force-dynamic";

/** Listado de presupuestos de la clínica + KPIs de seguimiento. */
export async function GET(request: NextRequest) {
  try {
    const user = await requireClinicUser(request);
    const db = getServiceClient();
    const { searchParams } = new URL(request.url);
    const estado = searchParams.get("estado");
    const idCliente = searchParams.get("id_cliente");

    let query = db
      .from("presupuestos")
      .select("*")
      .eq("id_clinica", user.clinicId)
      .order("created_at", { ascending: false })
      .limit(500);
    if (estado) query = query.eq("estado", estado);
    if (idCliente && /^\d+$/.test(idCliente)) query = query.eq("id_cliente", Number(idCliente));

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const rows = (data || []) as Presupuesto[];

    const sum = (arr: Presupuesto[]) => arr.reduce((a, p) => a + Number(p.total || 0), 0);
    const pendientes = rows.filter((p) => p.estado === "enviado" || p.estado === "visto");
    const aceptados = rows.filter((p) => p.estado === "aceptado");
    const rechazados = rows.filter((p) => p.estado === "rechazado" || p.estado === "caducado");
    const decididos = aceptados.length + rechazados.length;

    return NextResponse.json({
      success: true,
      presupuestos: rows,
      kpis: {
        pendientes: pendientes.length,
        importe_pendiente: Math.round(sum(pendientes) * 100) / 100,
        aceptados: aceptados.length,
        importe_aceptado: Math.round(sum(aceptados) * 100) / 100,
        tasa_aceptacion: decididos > 0 ? Math.round((aceptados.length / decididos) * 100) : null,
      },
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}

/** Crea un presupuesto. Si `enviar: true`, lo manda por WhatsApp en el mismo paso. */
export async function POST(request: NextRequest) {
  try {
    const user = await requireClinicUser(request);
    const db = getServiceClient();
    const body = await request.json();

    const nombre = String(body.paciente_nombre || "").trim().slice(0, 120);
    const telefono = String(body.paciente_telefono || "").replace(/[^\d+]/g, "").slice(0, 20);
    if (!nombre || telefono.replace(/\D/g, "").length < 9) {
      return NextResponse.json({ success: false, error: "Indica el nombre y un teléfono válido del paciente." }, { status: 400 });
    }
    const { lineas, subtotal, descuento_total, total } = calcularTotales(body.lineas);
    if (lineas.length === 0) {
      return NextResponse.json({ success: false, error: "Añade al menos un tratamiento al presupuesto." }, { status: 400 });
    }

    const year = new Date().getFullYear();
    const { count } = await db
      .from("presupuestos")
      .select("id", { count: "exact", head: true })
      .eq("id_clinica", user.clinicId)
      .gte("created_at", `${year}-01-01`);
    const numero = `P-${year}-${String((count || 0) + 1).padStart(4, "0")}`;

    const validoDias = Math.max(1, Math.min(365, Number(body.valido_dias) || 30));
    const validoHasta = new Date(Date.now() + validoDias * 86400000).toISOString().slice(0, 10);

    const insert = {
      id_clinica: user.clinicId,
      id_cliente: Number(body.id_cliente) > 0 ? Number(body.id_cliente) : null,
      numero,
      paciente_nombre: nombre,
      paciente_telefono: telefono,
      doctor_nombre: body.doctor_nombre ? String(body.doctor_nombre).slice(0, 120) : null,
      titulo: String(body.titulo || "Plan de tratamiento").trim().slice(0, 120) || "Plan de tratamiento",
      lineas,
      subtotal,
      descuento_total,
      total,
      financiacion_texto: body.financiacion_texto ? String(body.financiacion_texto).slice(0, 200) : null,
      notas_paciente: body.notas_paciente ? String(body.notas_paciente).slice(0, 2000) : null,
      notas_internas: body.notas_internas ? String(body.notas_internas).slice(0, 2000) : null,
      estado: "borrador",
      token: generarToken(),
      valido_hasta: validoHasta,
      creado_por: user.email,
    };

    const { data: created, error } = await db.from("presupuestos").insert(insert).select("*").single();
    if (error || !created) throw new Error(error?.message || "No se pudo crear el presupuesto.");

    await writeAudit(request, user, {
      accion: "crear_presupuesto",
      entidad: "presupuesto",
      entidadId: created.id,
      detalle: { numero, total, paciente: nombre },
    });

    let envio: { ok: boolean; canal: string; error?: string } | null = null;
    let presupuesto = created as Presupuesto;
    if (body.enviar) {
      envio = await enviarPresupuestoWhatsApp(presupuesto, "envio");
      if (envio.ok) {
        const now = new Date().toISOString();
        const { data: upd } = await db
          .from("presupuestos")
          .update({ estado: "enviado", enviado_at: now, proximo_recordatorio_at: calcularProximoRecordatorio(now, 0), updated_at: now })
          .eq("id", created.id)
          .select("*")
          .single();
        if (upd) presupuesto = upd as Presupuesto;
      }
    }

    return NextResponse.json({ success: true, presupuesto, envio });
  } catch (err) {
    return authErrorResponse(err);
  }
}
