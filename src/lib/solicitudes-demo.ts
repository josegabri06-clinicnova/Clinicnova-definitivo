import { DateTime } from "luxon";

export const fases = {
  pendiente: "Pendiente",
  seguimiento: "Seguimiento",
  reservada: "Demo reservada",
  realizada: "Demo realizada",
  ganada: "Ganada · primer pago",
  perdida: "Perdida",
  cerrada: "Cerrada sin clasificar",
  excluida: "No contactar",
};
export type Fase = keyof typeof fases;
export const filtros = ["abiertas", "pendiente", "revisar", "reservada", "ganada", "perdida", "cerrada", "excluida", "comparativa", "ads"] as const;
export function finalizada(fase: Fase) {
  return ["cerrada","excluida","ganada","perdida"].includes(fase);
}
export type Filtro = typeof filtros[number];
export const limite = 20;
export const zona = "Europe/Madrid";
export type Solicitud = {
  id: number;
  nombre: string;
  creado_at: string;
  origen: string | null;
  fase: Fase;
  proxima_at: string | null;
  revision: number;
};
export type Contacto = { email: string; telefono: string };
export type Cambio = Pick<Solicitud,"id"|"revision"|"fase"> & { hora: string };
export type Fuente = {
  listar: (filtro: Filtro, pagina: number) => Promise<{filas: Solicitud[]; total: number}>;
  contacto: (id: number) => Promise<Contacto>;
  guardar: (cambio: Cambio) => Promise<void>;
};
export function requiereHora(fase: Fase) {
  return ["seguimiento","reservada","realizada"].includes(fase);
}
export function validarCambio(c: Cambio, ahora = Date.now()) {
  if (!c || !Number.isSafeInteger(c.id) || c.id < 1 ||
      !Number.isSafeInteger(c.revision) || c.revision < 0 ||
      typeof c.fase !== "string" || !Object.hasOwn(fases,c.fase) ||
      typeof c.hora !== "string") return null;
  if (!requiereHora(c.fase)) return c.hora === "" ? {fase:c.fase, proxima_at:null} : null;
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(c.hora)) return null;
  const dt = DateTime.fromISO(c.hora, {zone:zona});
  if (!dt.isValid || dt.toFormat("yyyy-MM-dd'T'HH:mm") !== c.hora ||
      dt.getPossibleOffsets().length !== 1 || dt.toMillis() <= ahora) return null;
  return { fase:c.fase, proxima_at:dt.toUTC().toISO() };
}
