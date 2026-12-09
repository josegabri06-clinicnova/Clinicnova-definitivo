import { NextRequest, NextResponse } from "next/server";
import { requireClinicUser, getServiceClient, authErrorResponse } from "@/lib/server-auth";
import { writeAudit } from "@/lib/audit";
import { calcularTotales } from "@/lib/presupuestos";

export const dynamic = "force-dynamic";

async function loadOwned(id: string, clinicId: number) {
  if (!/^\d+$/.test(id)) return null;
  const { data } = await getServiceClient()
    .from("presupuestos")
    .select("*")
    .eq("id", Number(id))
    .eq("id_clinica", clinicId)
    .maybeSingle();
  return data;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireClinicUser(request);
    const { id } = await params;
    const p = await loadOwned(id, user.clinicId);
    if (!p) return NextResponse.json({ success: false, error: "Presupuesto no encontrado." }, { status: 404 });
    return NextResponse.json({ success: true, presupuesto: p });
  } catch (err) {
    return authErrorResponse(err);
  }
}

/**
 * Edición:
 * - En borrador se puede cambiar todo el contenido.
 * - En cualquier estado: notas internas, y cambio manual de estado (p. ej. el paciente aceptó en consulta).
 * - `pausar_recordatorios: true` detiene los recordatorios automáticos.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireClinicUser(request);
    const { id } = await params;
    const p = await loadOwned(id, user.clinicId);
    if (!p) return NextResponse.json({ success: false, error: "Presupuesto no encontrado." }, { status: 404 });

    const body = await request.json();
    const now = new Date().toISOString();
    const update: Record<string, unknown> = { updated_at: now };

    if (body.notas_internas !== undefined) update.notas_internas = String(body.notas_internas || "").slice(0, 2000) || null;

    if (p.estado === "borrador") {
      if (body.lineas !== undefined) {
        const t = calcularTotales(body.lineas);
        if (t.lineas.length === 0) return NextResponse.json({ success: false, error: "Añade al menos un tratamiento." }, { status: 400 });
        Object.assign(update, t);
      }
      for (const k of ["titulo", "doctor_nombre", "financiacion_texto", "notas_paciente", "paciente_nombre"] as const) {
        if (body[k] !== undefined) update[k] = String(body[k] || "").slice(0, k === "notas_paciente" ? 2000 : 200) || null;
      }
      if (body.paciente_telefono !== undefined) update.paciente_telefono = String(body.paciente_telefono).replace(/[^\d+]/g, "").slice(0, 20);
    }

    if (body.estado !== undefined) {
      const permitido = ["aceptado", "rechazado", "caducado"];
      if (!permitido.includes(body.estado)) {
        return NextResponse.json({ success: false, error: "Estado no permitido." }, { status: 400 });
      }
      update.estado = body.estado;
      update.respondido_at = now;
      update.proximo_recordatorio_at = null;
      if (body.estado === "aceptado") update.aceptacion_nombre = `Marcado en clínica por ${user.email}`;
      if (body.estado === "rechazado" && body.motivo_rechazo) update.motivo_rechazo = String(body.motivo_rechazo).slice(0, 500);
    }

    if (body.pausar_recordatorios) update.proximo_recordatorio_at = null;

    const { data, error } = await getServiceClient().from("presupuestos").update(update).eq("id", p.id).select("*").single();
    if (error) throw new Error(error.message);

    await writeAudit(request, user, {
      accion: body.estado ? `presupuesto_${body.estado}` : "editar_presupuesto",
      entidad: "presupuesto",
      entidadId: p.id,
      detalle: { numero: p.numero, campos: Object.keys(update) },
    });
    return NextResponse.json({ success: true, presupuesto: data });
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireClinicUser(request);
    const { id } = await params;
    const p = await loadOwned(id, user.clinicId);
    if (!p) return NextResponse.json({ success: false, error: "Presupuesto no encontrado." }, { status: 404 });
    if (p.estado !== "borrador") {
      return NextResponse.json({ success: false, error: "Solo se pueden borrar borradores. Un presupuesto enviado se marca como rechazado o caducado." }, { status: 400 });
    }
    const { error } = await getServiceClient().from("presupuestos").delete().eq("id", p.id);
    if (error) throw new Error(error.message);
    await writeAudit(request, user, { accion: "borrar_presupuesto", entidad: "presupuesto", entidadId: p.id, detalle: { numero: p.numero } });
    return NextResponse.json({ success: true });
  } catch (err) {
    return authErrorResponse(err);
  }
}
