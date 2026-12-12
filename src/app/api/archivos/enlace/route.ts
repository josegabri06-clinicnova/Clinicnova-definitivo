import { NextRequest, NextResponse } from "next/server";
import { requireClinicUser, authErrorResponse, getServiceClient, AuthError, ClinicUser } from "@/lib/server-auth";
import { writeAudit } from "@/lib/audit";

/**
 * POST /api/archivos/enlace  { ref }  (ref = URL guardada del fichero o su ruta en el bucket)
 *
 * El bucket «facturas» es privado: las facturas y los documentos de pacientes solo se abren con
 * un enlace temporal (5 minutos) que da el servidor tras comprobar que el fichero es de la
 * clínica del usuario. Cada apertura queda en audit_log.
 */

export const dynamic = "force-dynamic";

const BUCKET = "facturas";
const SEGUNDOS = 300;

/** Ruta dentro del bucket a partir de una URL de Storage (pública, firmada o autenticada) o de la ruta tal cual. */
function rutaEnBucket(ref: string): string | null {
  const limpio = String(ref || "").split("?")[0].trim();
  if (!limpio) return null;
  const m = limpio.match(/\/storage\/v1\/object\/(?:(?:public|authenticated|sign)\/)?([^/]+)\/(.+)$/);
  let ruta = m ? (m[1] === BUCKET ? m[2] : null) : limpio.replace(/^\/+/, "");
  if (!ruta) return null;
  try {
    ruta = decodeURIComponent(ruta);
  } catch {
    // se deja tal cual
  }
  if (ruta.includes("..") || ruta.length > 500) return null;
  return ruta;
}

async function rutaDeMiClinica(user: ClinicUser, ruta: string): Promise<boolean> {
  const db = getServiceClient();
  const partes = ruta.split("/");

  // facturas-pdf/<id_clinica>/...
  if (partes[0] === "facturas-pdf" && /^\d+$/.test(partes[1] || "")) {
    return Number(partes[1]) === Number(user.clinicId);
  }
  // pacientes/<id_cliente>/...
  if (partes[0] === "pacientes" && /^\d+$/.test(partes[1] || "")) {
    const { data } = await db.from("clientes").select("id_clinica").eq("id_cliente", Number(partes[1])).maybeSingle();
    return Boolean(data) && Number(data!.id_clinica) === Number(user.clinicId);
  }
  // Otros (p. ej. facturas subidas para procesar): tiene que haber una factura de la clínica que lo enlace
  const nombre = partes[partes.length - 1];
  const { data } = await db
    .from("facturas")
    .select("id_factura")
    .eq("id_clinica", user.clinicId)
    .ilike("pdf_url", `%${nombre.replace(/[%_\\]/g, (c) => `\\${c}`)}`)
    .limit(1);
  return Boolean(data?.length);
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireClinicUser(request);
    const body = (await request.json().catch(() => ({}))) as { ref?: unknown };
    const ruta = rutaEnBucket(String(body.ref || ""));
    if (!ruta) throw new AuthError("Archivo no válido.", 400);
    if (!(await rutaDeMiClinica(user, ruta))) throw new AuthError("Archivo no encontrado en esta clínica.", 404);

    const { data, error } = await getServiceClient().storage.from(BUCKET).createSignedUrl(ruta, SEGUNDOS);
    if (error || !data?.signedUrl) throw new AuthError("No se ha podido abrir el archivo.", 404);

    await writeAudit(request, user, { accion: "ver_documento", entidad: "archivo", entidadId: ruta });
    return NextResponse.json({ success: true, url: data.signedUrl });
  } catch (err) {
    return authErrorResponse(err);
  }
}
