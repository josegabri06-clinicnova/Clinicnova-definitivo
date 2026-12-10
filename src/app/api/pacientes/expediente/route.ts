import { NextRequest, NextResponse } from "next/server";
import { requireClinicUser, authErrorResponse, getServiceClient, AuthError, ClinicUser } from "@/lib/server-auth";
import { writeAudit } from "@/lib/audit";

/**
 * Historial clínico del paciente (datos de salud, RGPD art. 9) y su lista de documentos.
 *
 * Antes el navegador los leía y escribía directamente en `configuracion_app`, una tabla sin
 * columna de clínica: no se podía impedir con RLS que una clínica leyera el historial de otra.
 * Ahora pasan siempre por aquí: se comprueba que el paciente es de la clínica del usuario, se
 * guarda en `expedientes_clinicos` (con id_clinica y RLS) y cada acceso queda en audit_log.
 *
 * GET  /api/pacientes/expediente?id=<id_cliente>&tipo=expediente|documentos
 * PUT  /api/pacientes/expediente  { id, tipo, datos }
 */

export const dynamic = "force-dynamic";

type Tipo = "expediente" | "documentos";
const CLAVE_ANTIGUA: Record<Tipo, string> = { expediente: "paciente_expediente_", documentos: "paciente_docs_" };
const MAX_BYTES = 2_000_000;

function leerTipo(v: unknown): Tipo {
  if (v === "expediente" || v === "documentos") return v;
  throw new AuthError("Tipo de datos no válido.", 400);
}

function leerId(v: unknown): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new AuthError("Paciente no válido.", 400);
  return n;
}

/** El paciente tiene que ser de la clínica del usuario (o del superadmin que la ha elegido). */
async function comprobarPaciente(user: ClinicUser, idCliente: number) {
  const { data } = await getServiceClient()
    .from("clientes")
    .select("id_cliente, id_clinica")
    .eq("id_cliente", idCliente)
    .maybeSingle();
  if (!data || Number(data.id_clinica) !== Number(user.clinicId)) {
    throw new AuthError("Paciente no encontrado en esta clínica.", 404);
  }
}

async function leerDatos(idCliente: number, tipo: Tipo): Promise<unknown> {
  const db = getServiceClient();
  const { data, error } = await db
    .from("expedientes_clinicos")
    .select("datos")
    .eq("id_cliente", idCliente)
    .eq("tipo", tipo)
    .maybeSingle();
  if (!error && data) return data.datos;

  // Datos todavía en el sitio antiguo (o migración sin ejecutar)
  const { data: antiguo } = await db
    .from("configuracion_app")
    .select("valor")
    .eq("clave", `${CLAVE_ANTIGUA[tipo]}${idCliente}`)
    .maybeSingle();
  if (!antiguo?.valor) return null;
  try {
    return JSON.parse(antiguo.valor);
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireClinicUser(request);
    const sp = request.nextUrl.searchParams;
    const idCliente = leerId(sp.get("id"));
    const tipo = leerTipo(sp.get("tipo") || "expediente");
    await comprobarPaciente(user, idCliente);

    const datos = await leerDatos(idCliente, tipo);
    if (tipo === "expediente") {
      await writeAudit(request, user, { accion: "ver_historial", entidad: "paciente", entidadId: idCliente });
    }
    return NextResponse.json({ success: true, datos });
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const user = await requireClinicUser(request);
    const body = (await request.json().catch(() => ({}))) as { id?: unknown; tipo?: unknown; datos?: unknown };
    const idCliente = leerId(body.id);
    const tipo = leerTipo(body.tipo);
    if (body.datos === null || typeof body.datos !== "object") throw new AuthError("Datos no válidos.", 400);
    if (JSON.stringify(body.datos).length > MAX_BYTES) throw new AuthError("El expediente es demasiado grande.", 413);
    await comprobarPaciente(user, idCliente);

    const db = getServiceClient();
    const ahora = new Date().toISOString();
    const { error } = await db.from("expedientes_clinicos").upsert(
      {
        id_cliente: idCliente,
        tipo,
        id_clinica: user.clinicId,
        datos: body.datos,
        updated_at: ahora,
        updated_by: user.userId,
      },
      { onConflict: "id_cliente,tipo" },
    );

    if (error) {
      // Si aún no se ha ejecutado la migración, se sigue guardando donde antes para no perder datos
      console.warn("[Expediente] expedientes_clinicos no disponible, se usa configuracion_app:", error.code);
      const { error: errAntiguo } = await db
        .from("configuracion_app")
        .upsert({ clave: `${CLAVE_ANTIGUA[tipo]}${idCliente}`, valor: JSON.stringify(body.datos) }, { onConflict: "clave" });
      if (errAntiguo) throw errAntiguo;
    }

    await writeAudit(request, user, {
      accion: tipo === "expediente" ? "editar_historial" : "editar_documentos_paciente",
      entidad: "paciente",
      entidadId: idCliente,
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    return authErrorResponse(err);
  }
}
