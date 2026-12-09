import { getServiceClient } from "./server-auth";
import { cifrarPin, type EstadoPin } from "./pin";

/**
 * Almacén de PIN en la tabla `pines_acceso` (solo accesible con la clave de servicio:
 * RLS activado y sin políticas). Un PIN de 4 cifras cifrado se puede adivinar probando
 * las 10.000 combinaciones, así que el valor cifrado nunca debe poder leerse desde el navegador.
 *
 * Si la tabla aún no existe (migración sin ejecutar), `disponible` es false y se usa el
 * modo antiguo (PIN en `trabajadores_v2.horario_trabajo.pin`) solo para no bloquear a nadie.
 */

export type TipoPerfil = "director" | "doctor";

interface FilaPin {
  hash: string | null;
  intentos: number | null;
  bloqueado_hasta: string | null;
  actualizado_at: string | null;
}

function tablaNoExiste(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "42P01" || error.code === "PGRST205" || /pines_acceso/.test(error.message || "");
}

export async function leerPin(clinicId: number, tipo: TipoPerfil, id: number): Promise<{ disponible: boolean; estado: EstadoPin | null }> {
  const { data, error } = await getServiceClient()
    .from("pines_acceso")
    .select("hash, intentos, bloqueado_hasta, actualizado_at")
    .eq("id_clinica", clinicId)
    .eq("tipo", tipo)
    .eq("id_perfil", id)
    .maybeSingle();
  if (tablaNoExiste(error)) return { disponible: false, estado: null };
  if (error) throw error;
  const fila = data as FilaPin | null;
  return {
    disponible: true,
    estado: fila ? { hash: fila.hash, intentos: fila.intentos || 0, bloqueado_hasta: fila.bloqueado_hasta, actualizado_at: fila.actualizado_at } : null,
  };
}

/** Todos los PIN de doctores de una clínica (para saber quién tiene PIN y quién está bloqueado). */
export async function leerPinesDoctores(clinicId: number): Promise<{ disponible: boolean; porId: Map<number, EstadoPin> }> {
  const { data, error } = await getServiceClient()
    .from("pines_acceso")
    .select("id_perfil, hash, intentos, bloqueado_hasta")
    .eq("id_clinica", clinicId)
    .eq("tipo", "doctor");
  if (tablaNoExiste(error)) return { disponible: false, porId: new Map() };
  if (error) throw error;
  const porId = new Map<number, EstadoPin>();
  for (const f of data || []) {
    porId.set(Number(f.id_perfil), { hash: f.hash, intentos: f.intentos || 0, bloqueado_hasta: f.bloqueado_hasta });
  }
  return { disponible: true, porId };
}

export async function guardarEstadoPin(clinicId: number, tipo: TipoPerfil, id: number, estado: EstadoPin): Promise<boolean> {
  const { error } = await getServiceClient()
    .from("pines_acceso")
    .upsert(
      {
        id_clinica: clinicId,
        tipo,
        id_perfil: id,
        hash: estado.hash ?? null,
        intentos: estado.intentos ?? 0,
        bloqueado_hasta: estado.bloqueado_hasta ?? null,
        actualizado_at: estado.actualizado_at ?? new Date().toISOString(),
      },
      { onConflict: "id_clinica,tipo,id_perfil" }
    );
  if (tablaNoExiste(error)) return false;
  if (error) throw error;
  return true;
}

/**
 * Fija el PIN de un doctor: lo guarda cifrado en `pines_acceso` y borra cualquier PIN antiguo
 * en claro de su ficha. Si la tabla aún no existe, lo deja en la ficha como antes (modo temporal).
 */
export async function fijarPinDoctor(clinicId: number, idTrabajador: number, pin: string): Promise<"cifrado" | "antiguo"> {
  const db = getServiceClient();
  const ok = await guardarEstadoPin(clinicId, "doctor", idTrabajador, {
    hash: cifrarPin(pin),
    intentos: 0,
    bloqueado_hasta: null,
    actualizado_at: new Date().toISOString(),
  });

  const { data: w } = await db.from("trabajadores_v2").select("horario_trabajo").eq("id_trabajador", idTrabajador).eq("id_clinica", clinicId).maybeSingle();
  const h = { ...((w?.horario_trabajo || {}) as Record<string, unknown>) };
  delete h.pin;
  delete h.pin_hash;
  delete h.pin_intentos;
  delete h.pin_bloqueado_hasta;
  if (!ok) h.pin = pin;
  await db.from("trabajadores_v2").update({ horario_trabajo: h, updated_at: new Date().toISOString() }).eq("id_trabajador", idTrabajador).eq("id_clinica", clinicId);
  return ok ? "cifrado" : "antiguo";
}

/** PIN antiguo guardado en claro en la ficha del doctor (versiones anteriores de ClinicNova). */
export function pinAntiguo(trabajador: { pin?: unknown; horario_trabajo?: unknown } | null | undefined): string {
  const h = (trabajador?.horario_trabajo || {}) as Record<string, unknown>;
  return String(h.pin || trabajador?.pin || "").trim();
}
