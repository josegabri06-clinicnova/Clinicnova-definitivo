import { getEstadoCita, isAsistenciaConfirmada, isAsistenciaSinConfirmar, AVISOS_ASISTENCIA, iniciales } from '@/lib/estados-cita';

export interface CitaVista {
  id: string;
  fecha: string;
  hora: string;
  duracion?: number;
  pacienteNombre: string;
  telefono?: string;
  tipo?: string;
  estado: string;
  notas?: string;
  doctor_name?: string;
  doctor_palette?: { dot?: string; hex?: string } | null;
}

export function StatusBadge({ estado, size = 'sm' }: { estado: string; size?: 'sm' | 'xs' }) {
  const e = getEstadoCita(estado);
  return (
    <span
      title={e.resumen ? `${e.label}: ${e.resumen}` : e.label}
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold whitespace-nowrap ${e.color} ${size === 'xs' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${e.dotColor}`}></span>
      {e.label}
    </span>
  );
}

export function AsistenciaChip({ apt }: { apt: CitaVista }) {
  if (isAsistenciaSinConfirmar(apt)) {
    return (
      <span title={AVISOS_ASISTENCIA.sinConfirmar.descripcion} className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
        <i className="ri-alarm-warning-line"></i>
        {AVISOS_ASISTENCIA.sinConfirmar.label}
      </span>
    );
  }
  const estado = (apt.estado || '').toLowerCase();
  if (isAsistenciaConfirmada(apt) && estado !== 'cancelada' && estado !== 'no show') {
    return (
      <span title={AVISOS_ASISTENCIA.confirmada.descripcion} className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
        <i className="ri-whatsapp-line"></i>
        {AVISOS_ASISTENCIA.confirmada.label}
      </span>
    );
  }
  return null;
}

function contactLinks(apt: CitaVista, clinicName: string) {
  const phone = (apt.telefono || '').replace(/\D/g, '');
  const intl = phone.length === 9 ? `34${phone}` : phone;
  const nombre = (apt.pacienteNombre || '').split(' ')[0];
  const fecha = apt.fecha ? new Date(`${apt.fecha}T00:00:00`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
  const texto = `Hola ${nombre}, te escribimos de ${clinicName} sobre tu cita del ${fecha} a las ${apt.hora} h.`;
  return {
    wa: intl ? `https://wa.me/${intl}?text=${encodeURIComponent(texto)}` : '',
    tel: apt.telefono ? `tel:${apt.telefono.replace(/\s/g, '')}` : '',
  };
}

function IconLink({ href, icon, label, className }: { href: string; icon: string; label: string; className: string }) {
  if (!href) return null;
  return (
    <a
      href={href}
      target={href.startsWith('http') ? '_blank' : undefined}
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      title={label}
      aria-label={label}
      className={`w-10 h-10 xl:w-9 xl:h-9 rounded-xl xl:rounded-lg flex items-center justify-center transition-colors flex-shrink-0 ${className}`}
    >
      <i className={`${icon} text-lg`}></i>
    </a>
  );
}

/**
 * Fila de cita que se adapta al dispositivo:
 * - Móvil / panel estrecho (`compact`): tarjeta compacta.
 * - Tablet y ordenador: fila en columnas (hora · paciente · especialista · estado · acciones).
 */
export default function AppointmentRow({ apt, clinicName, onOpen, compact = false }: { apt: CitaVista; clinicName: string; onOpen: () => void; compact?: boolean }) {
  const { wa, tel } = contactLinks(apt, clinicName);
  const estado = (apt.estado || '').toLowerCase();
  const cerrada = estado === 'completada' || estado === 'cancelada' || estado === 'no show';
  const accent = apt.doctor_palette?.hex || '#0ea5e9';
  const doctor = apt.doctor_name || 'Sin asignar';

  const open = (e: React.KeyboardEvent | React.MouseEvent) => {
    if ('key' in e && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    onOpen();
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={open}
      style={{ borderLeftColor: accent }}
      className={`cv-auto group bg-white border border-gray-200 border-l-4 rounded-xl cursor-pointer transition-all hover:border-gray-300 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${cerrada ? 'opacity-75 hover:opacity-100' : ''}`}
    >
      {/* Tarjeta compacta (móvil o panel lateral) */}
      <div className={`${compact ? '' : 'xl:hidden'} p-3 grid grid-cols-[52px_minmax(0,1fr)] gap-3`}>
        <div className="pt-0.5">
          <div className="text-base font-bold text-gray-900 leading-none">{apt.hora}</div>
          <div className="text-[11px] text-gray-400 mt-1">{apt.duracion || 30} min</div>
        </div>
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-2">
            <p className="font-semibold text-gray-900 truncate">{apt.pacienteNombre}</p>
            <StatusBadge estado={apt.estado} size="xs" />
          </div>
          <p className="text-xs text-gray-500 truncate mt-0.5">{apt.tipo || 'Consulta'}</p>
          <div className="flex items-center gap-2 mt-2">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: accent }}></span>
              <span className="text-xs text-gray-600 truncate">{doctor}</span>
            </div>
            <IconLink href={wa} icon="ri-whatsapp-line" label="Escribir por WhatsApp" className="text-emerald-600 bg-emerald-50 hover:bg-emerald-100" />
            <IconLink href={tel} icon="ri-phone-line" label="Llamar" className="text-sky-600 bg-sky-50 hover:bg-sky-100" />
          </div>
          <div className="empty:hidden mt-2"><AsistenciaChip apt={apt} /></div>
        </div>
      </div>

      {/* Fila en columnas (tablet y ordenador) */}
      {!compact && (
        <div className="hidden xl:grid grid-cols-[64px_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.3fr)_auto] items-center gap-4 px-4 py-3">
          <div>
            <div className="text-base font-bold text-gray-900 leading-none">{apt.hora}</div>
            <div className="text-[11px] text-gray-400 mt-1">{apt.duracion || 30} min</div>
          </div>
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-full bg-gray-100 text-gray-600 text-xs font-bold flex items-center justify-center flex-shrink-0">{iniciales(apt.pacienteNombre)}</span>
            <div className="min-w-0">
              <p className="font-semibold text-gray-900 truncate">{apt.pacienteNombre}</p>
              <p className="text-xs text-gray-500 truncate">{apt.tipo || 'Consulta'}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: accent }}></span>
            <span className="text-sm text-gray-700 truncate">{doctor}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <StatusBadge estado={apt.estado} />
            <AsistenciaChip apt={apt} />
          </div>
          <div className="flex items-center gap-1">
            <IconLink href={wa} icon="ri-whatsapp-line" label="Escribir por WhatsApp" className="text-emerald-600 hover:bg-emerald-50" />
            <IconLink href={tel} icon="ri-phone-line" label="Llamar" className="text-sky-600 hover:bg-sky-50" />
            <span className="w-9 h-9 rounded-lg flex items-center justify-center text-gray-400 group-hover:text-gray-700" aria-hidden="true">
              <i className="ri-arrow-right-s-line text-xl"></i>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
