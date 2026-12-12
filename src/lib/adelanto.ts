export type Intervalo = {fecha:string; fecha_fin:string; id_trabajador:number};
export function duracionReal(cita: Intervalo) {
  const ms = Date.parse(cita.fecha_fin) - Date.parse(cita.fecha);
  return ms > 0 && ms % 60000 === 0 && ms <= 24*3600000 ? ms/60000 : 0;
}
export function cabeEnHueco(cita: Intervalo, worker: number, inicio: number, minutos: number) {
  const duration = duracionReal(cita);
  return worker > 0 && Number(cita.id_trabajador) === worker &&
    Number.isInteger(minutos) && minutos <= 1440 && duration > 0 && duration <= minutos &&
    Date.parse(cita.fecha) >= inicio + minutos*60000;
}

export function respuestaAdelanto(button: string) {
  const match = /^rec_(yes|no)_([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/.exec(button);
  return match ? { aceptar: match[1] === "yes", oferta: match[2] } : null;
}
