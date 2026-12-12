import { DateTime } from "luxon";

export type Cita = {
  id_cita: number; id_trabajador: number | null; fecha: string; fecha_fin: string | null; estado: string | null;
};
export type Oferta = {
  origen: number; destino: number; id_trabajador: number; inicio: string;
  fin: string; anterior: string; anterior_fin: string; estado: string;
};
export type Impacto = {
  cancelados: number; recuperados: number; minutos: number; porcentaje: number | null;
};

function hora(raw: string | null, zone: string) {
  return DateTime.fromISO((raw || "").replace(" ", "T"), { zone });
}

// En instalaciones sin zona, Postgres puede guardar el reloj local como UTC en la oferta.
function coincide(raw: string | null, guardada: string, zone: string) {
  const local = hora(raw, zone);
  const instante = Date.parse(guardada);
  if (!raw || !local.isValid) return false;
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(raw)) return local.toMillis() === instante;
  const reloj = hora(raw, "utc").toMillis();
  return local.getPossibleOffsets().length === 1 &&
    local.toUTC(0, { keepLocalTime: true }).toMillis() === reloj &&
    (local.toMillis() === instante || reloj === instante);
}

export function medirAgenda(citas: Cita[], ofertas: Oferta[], mes: string, zona: string): Impacto {
  const porId = new Map(citas.map(c => [c.id_cita, c]));
  const cancelaciones = new Map<number, string>();
  for (const c of citas) {
    if (!["cancelada", "cancelled"].includes(c.estado?.trim().toLowerCase() || "")) continue;
    const t = hora(c.fecha, zona);
    if (!t.isValid || t.toFormat("yyyy-MM") !== mes) continue;
    const profesional = c.id_trabajador ?? "sin-" + c.id_cita;
    cancelaciones.set(c.id_cita, profesional + "/" + t.toMillis());
  }
  const cancelados = new Set(cancelaciones.values()).size;
  const cubiertos = new Set<string>();
  const destinos = new Set<number>();
  let minutos = 0;
  for (const o of ofertas) {
    const clave = cancelaciones.get(o.origen);
    if (o.estado !== "aceptada" || !clave || cubiertos.has(clave) || destinos.has(o.destino)) continue;
    const h = porId.get(o.origen);
    const c = porId.get(o.destino);
    if (!h || !c || h.id_trabajador !== o.id_trabajador || c.id_trabajador !== o.id_trabajador ||
        !["confirmada", "completada"].includes(c.estado?.trim().toLowerCase() || "")) continue;
    const inicio = hora(h.fecha, zona).toMillis();
    const duracion = Date.parse(o.anterior_fin) - Date.parse(o.anterior);
    if (!coincide(h.fecha, o.inicio, zona) || !coincide(h.fecha_fin, o.fin, zona) ||
        inicio !== hora(c.fecha, zona).toMillis() || !Number.isInteger(duracion / 60000) ||
        duracion <= 0 || duracion > hora(h.fecha_fin, zona).toMillis() - inicio ||
        hora(c.fecha_fin, zona).toMillis() !== inicio + duracion) continue;
    cubiertos.add(clave);
    destinos.add(o.destino);
    minutos += duracion / 60000;
  }
  const recuperados = cubiertos.size;
  return { cancelados, recuperados, minutos, porcentaje: cancelados ? 100 * recuperados / cancelados : null };
}
