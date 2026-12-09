import { NextRequest } from "next/server";
import { getServiceClient, getRequestIp, ClinicUser } from "./server-auth";

export interface AuditEntry {
  accion: string;
  entidad?: string;
  entidadId?: string | number | null;
  detalle?: Record<string, unknown>;
}

/** Inserta una entrada en audit_log. Nunca lanza: un fallo de registro no debe romper la operación. */
export async function writeAudit(request: NextRequest | null, user: Partial<ClinicUser> | null, entry: AuditEntry) {
  try {
    let perfil: string | null = user?.profileName || null;
    if (perfil) {
      try { perfil = decodeURIComponent(perfil); } catch { /* se deja tal cual */ }
    }
    await getServiceClient().from("audit_log").insert({
      id_clinica: user?.clinicId ?? null,
      user_id: user?.userId ?? null,
      user_email: user?.email ?? null,
      perfil,
      accion: entry.accion.slice(0, 80),
      entidad: entry.entidad?.slice(0, 40) ?? null,
      entidad_id: entry.entidadId != null ? String(entry.entidadId).slice(0, 80) : null,
      detalle: entry.detalle ?? {},
      ip: request ? getRequestIp(request) : null,
      user_agent: request?.headers.get("user-agent")?.slice(0, 300) ?? null,
    });
  } catch (err) {
    console.warn("[Audit] No se pudo registrar la acción:", entry.accion, err);
  }
}
