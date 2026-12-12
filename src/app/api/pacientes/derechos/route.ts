import { NextRequest, NextResponse } from "next/server";
import { requireClinicUser, getServiceClient, authErrorResponse, exigirDireccion, AuthError } from "@/lib/server-auth";
import { writeAudit } from "@/lib/audit";
import { getPhoneVariants } from "@/lib/supabase";
import { LEGAL } from "@/lib/legal-info";

export const dynamic = "force-dynamic";

/**
 * Derechos de acceso y portabilidad (arts. 15 y 20 RGPD).
 * GET /api/pacientes/derechos?id_cliente=123 → JSON con todos los datos del paciente en la clínica.
 * Solo la dirección de la clínica (perfil de Director con PIN) puede exportar, y queda en el registro de accesos.
 */
export async function GET(request: NextRequest) {
  try {
    const user = await requireClinicUser(request);
    exigirDireccion(user, request, "Solo la dirección de la clínica (con su PIN) puede exportar los datos de un paciente.");

    const idCliente = Number(request.nextUrl.searchParams.get("id_cliente") || "");
    if (!Number.isInteger(idCliente) || idCliente <= 0) throw new AuthError("Falta el paciente.", 400);

    const db = getServiceClient();
    const { data: paciente, error } = await db
      .from("clientes")
      .select("*")
      .eq("id_cliente", idCliente)
      .eq("id_clinica", user.clinicId)
      .maybeSingle();
    if (error) throw error;
    if (!paciente) throw new AuthError("Paciente no encontrado en esta clínica.", 404);

    const fichaPaciente = paciente as Record<string, unknown>;
    const telefonos = getPhoneVariants(String(fichaPaciente.telefono || ""));
    const avisos: string[] = [];

    type Resultado<T> = { data: T | null; error: { message?: string } | null };
    async function seguro<T>(nombre: string, fn: () => PromiseLike<Resultado<T>>): Promise<T | null> {
      try {
        const { data, error: e } = await fn();
        if (e) {
          avisos.push(`${nombre}: ${e.message || "no disponible"}`);
          return null;
        }
        return data;
      } catch (e) {
        avisos.push(`${nombre}: ${e instanceof Error ? e.message : "no disponible"}`);
        return null;
      }
    }

    const citas = telefonos.length
      ? await seguro("citas", () =>
          db.from("citas_generadas_v2").select("*").eq("id_clinica", user.clinicId).in("telefono", telefonos).order("fecha", { ascending: false })
        )
      : [];

    // Historia clínica: tabla propia si existe; si no, el almacenamiento anterior en configuracion_app.
    let expediente: unknown = await seguro("expediente", () =>
      db.from("expedientes_clinicos").select("*").eq("id_cliente", idCliente).eq("id_clinica", user.clinicId).maybeSingle()
    );
    if (!expediente) {
      const fila = await seguro<{ valor: string | null }>("expediente (anterior)", () =>
        db.from("configuracion_app").select("valor").eq("clave", `paciente_expediente_${idCliente}`).maybeSingle()
      );
      if (fila?.valor) {
        try { expediente = JSON.parse(fila.valor); } catch { expediente = fila.valor; }
      }
    }

    const docsFila = await seguro<{ valor: string | null }>("documentos", () =>
      db.from("configuracion_app").select("valor").eq("clave", `paciente_docs_${idCliente}`).maybeSingle()
    );
    let documentos: unknown = null;
    if (docsFila?.valor) {
      try { documentos = JSON.parse(docsFila.valor); } catch { documentos = docsFila.valor; }
    }

    const presupuestos = await seguro("presupuestos", () =>
      db.from("presupuestos").select("*").eq("id_clinica", user.clinicId).eq("id_cliente", idCliente)
    );

    const nombre = String(fichaPaciente.nombre || "").trim();
    const facturas = nombre
      ? await seguro("facturas", () =>
          db.from("facturas").select("*").eq("id_clinica", user.clinicId).ilike("cliente_nombre", nombre)
        )
      : [];

    const comunicaciones = telefonos.length
      ? await seguro("preferencias de comunicación", () =>
          db.from("pacientes_comunicaciones").select("*").eq("id_clinica", user.clinicId).in("telefono", telefonos)
        )
      : [];

    await writeAudit(request, user, {
      accion: "exportar_datos_paciente",
      entidad: "paciente",
      entidadId: idCliente,
      detalle: { motivo: "derecho de acceso / portabilidad" },
    });

    const exportacion = {
      generado: new Date().toISOString(),
      generado_por: user.email,
      responsable: "La clínica titular de la cuenta (id " + user.clinicId + ")",
      encargado: LEGAL.marca,
      nota:
        "Copia de los datos personales del paciente tratados en " + LEGAL.marca +
        " (arts. 15 y 20 RGPD). Revise el contenido antes de entregarlo y no incluya anotaciones subjetivas de los profesionales si el paciente no tiene derecho a ellas (art. 18.3 Ley 41/2002).",
      paciente,
      citas: citas || [],
      historia_clinica: expediente,
      documentos,
      presupuestos: presupuestos || [],
      facturas: facturas || [],
      preferencias_comunicacion: comunicaciones || [],
      avisos,
    };

    return new NextResponse(JSON.stringify(exportacion, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="datos-paciente-${idCliente}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}
