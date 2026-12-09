/**
 * Estados de una cita: definición única con su significado, quién los pone y sus colores.
 * El valor (`value`) es el que se guarda en citas_generadas_v2.estado y NO cambia.
 */
export interface EstadoCita {
  value: 'Pendiente' | 'Confirmada' | 'Completada' | 'Cancelada' | 'No Show';
  label: string;
  /** Frase corta para tarjetas y tooltips */
  resumen: string;
  /** Explicación completa para la guía */
  descripcion: string;
  /** Quién o qué pone la cita en este estado */
  quien: string;
  icon: string;
  color: string;
  dotColor: string;
  solid: string;
}

export const ESTADOS_CITA: EstadoCita[] = [
  {
    value: 'Pendiente',
    label: 'Pendiente',
    resumen: 'Esperando a que el paciente la confirme',
    descripcion:
      'La cita está reservada, pero el paciente todavía no la ha aceptado. Al crearla así, al paciente le llega un WhatsApp con los botones «Confirmar», «Cambiar fecha» y «No podré ir», y en su portal le aparece el botón «Confirmar asistencia». Cuando confirma, pasa sola a «Confirmada».',
    quien: 'La clínica, al crear la cita',
    icon: 'ri-time-line',
    color: 'bg-amber-50 text-amber-700 border border-amber-200',
    dotColor: 'bg-amber-500',
    solid: 'bg-amber-500 text-white',
  },
  {
    value: 'Confirmada',
    label: 'Confirmada',
    resumen: 'Cita en firme',
    descripcion:
      'La cita está reservada y aceptada. Así quedan las citas que el paciente reserva él mismo por WhatsApp o en el portal, las que la clínica crea como confirmadas y las pendientes en las que el paciente pulsa «Confirmar».',
    quien: 'Automático (bot y portal) o la clínica',
    icon: 'ri-checkbox-circle-line',
    color: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    dotColor: 'bg-emerald-500',
    solid: 'bg-emerald-600 text-white',
  },
  {
    value: 'Completada',
    label: 'Completada',
    resumen: 'La hora ya pasó: paciente atendido',
    descripcion:
      'La cita ya se ha celebrado. ClinicNova la marca sola como completada 30 minutos después de su hora, salvo que esté cancelada o marcada como «No vino».',
    quien: 'Automático, al pasar la hora',
    icon: 'ri-check-double-line',
    color: 'bg-sky-50 text-sky-700 border border-sky-200',
    dotColor: 'bg-sky-500',
    solid: 'bg-sky-600 text-white',
  },
  {
    value: 'Cancelada',
    label: 'Cancelada',
    resumen: 'Anulada: el hueco queda libre',
    descripcion:
      'La anuló el paciente (desde WhatsApp o el portal) o la clínica. El hueco se ofrece al momento a otros pacientes con el motor anti-huecos.',
    quien: 'El paciente o la clínica',
    icon: 'ri-close-circle-line',
    color: 'bg-rose-50 text-rose-700 border border-rose-200',
    dotColor: 'bg-rose-500',
    solid: 'bg-rose-600 text-white',
  },
  {
    value: 'No Show',
    label: 'No vino',
    resumen: 'No se presentó y no avisó',
    descripcion:
      'El paciente no acudió y no avisó (en inglés, «no-show»). Lo marca la clínica a mano, mejor el mismo día: si no se marca, a los 30 minutos la cita pasa sola a «Completada». Sirve para medir las ausencias.',
    quien: 'La clínica, a mano',
    icon: 'ri-user-unfollow-line',
    color: 'bg-slate-100 text-slate-700 border border-slate-300',
    dotColor: 'bg-slate-500',
    solid: 'bg-slate-700 text-white',
  },
];

/** Avisos de asistencia (independientes del estado): solo para citas de las próximas 48 h. */
export const AVISOS_ASISTENCIA = {
  sinConfirmar: {
    label: 'Asistencia sin confirmar',
    corto: 'Sin confirmar · 48 h',
    descripcion:
      'La cita es en las próximas 48 horas y el paciente aún no ha confirmado (ni en WhatsApp ni en su portal). Hay más riesgo de que no venga: conviene escribirle o llamarle.',
  },
  confirmada: {
    label: 'Asistencia confirmada',
    corto: 'Viene seguro',
    descripcion: 'El paciente ha pulsado «Confirmar» en WhatsApp o en su portal: ha dicho que vendrá.',
  },
};

const FALLBACK: EstadoCita = {
  value: 'Pendiente',
  label: 'Sin estado',
  resumen: '',
  descripcion: '',
  quien: '',
  icon: 'ri-question-line',
  color: 'bg-gray-100 text-gray-700 border border-gray-200',
  dotColor: 'bg-gray-400',
  solid: 'bg-gray-500 text-white',
};

export function getEstadoCita(estado?: string | null): EstadoCita {
  const s = (estado || '').trim().toLowerCase().replace('_', ' ');
  return ESTADOS_CITA.find((e) => e.value.toLowerCase() === s) || { ...FALLBACK, label: estado || 'Sin estado' };
}

interface CitaLike {
  fecha?: string;
  hora?: string;
  estado?: string;
  notas?: string;
}

/** El paciente pulsó «Confirmar» en el recordatorio (queda anotado en las notas de la cita). */
export function isAsistenciaConfirmada(apt: CitaLike): boolean {
  const notas = (apt.notas || '').toLowerCase();
  return notas.includes('asistencia confirmada') || notas.includes('[confirmed_attendance]');
}

export function citaTimestamp(apt: CitaLike): number {
  if (!apt.fecha) return NaN;
  return new Date(`${apt.fecha}T${apt.hora ? `${apt.hora}:00` : '10:00:00'}`).getTime();
}

/** Cita activa en las próximas 48 h sin confirmación de asistencia del paciente. */
export function isAsistenciaSinConfirmar(apt: CitaLike, now = Date.now()): boolean {
  const estado = (apt.estado || '').toLowerCase();
  if (estado === 'cancelada' || estado === 'completada' || estado === 'no show') return false;
  if (isAsistenciaConfirmada(apt)) return false;
  const t = citaTimestamp(apt);
  return !isNaN(t) && t >= now && t <= now + 48 * 60 * 60 * 1000;
}

export function iniciales(nombre?: string): string {
  const partes = (nombre || '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '?';
  return ((partes[0][0] || '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}

/** Fecha local YYYY-MM-DD (sin el desfase de toISOString) */
export function fechaLocalISO(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
