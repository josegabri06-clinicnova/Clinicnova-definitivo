import { useState } from 'react';
import AppointmentRow, { CitaVista } from './AppointmentRow';
import { citaTimestamp, fechaLocalISO } from '@/lib/estados-cita';

interface ListViewProps {
  appointments: CitaVista[];
  onEditAppointment: (appointment: CitaVista) => void;
  clinicName: string;
}

type Alcance = 'proximas' | 'anteriores' | 'todas';

function tituloDia(fecha: string, hoy: string, manana: string, ayer: string) {
  const d = new Date(`${fecha}T00:00:00`);
  const txt = d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  const larga = txt.charAt(0).toUpperCase() + txt.slice(1);
  if (fecha === hoy) return { etiqueta: 'Hoy', larga };
  if (fecha === manana) return { etiqueta: 'Mañana', larga };
  if (fecha === ayer) return { etiqueta: 'Ayer', larga };
  return { etiqueta: '', larga };
}

export default function ListView({ appointments, onEditAppointment, clinicName }: ListViewProps) {
  // Por defecto se abre en "Próximas" (de hoy en adelante): lo que la recepción necesita ver primero
  const [alcance, setAlcance] = useState<Alcance>('proximas');

  const ahora = new Date();
  const hoy = fechaLocalISO(ahora);
  const manana = fechaLocalISO(new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 1));
  const ayer = fechaLocalISO(new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - 1));

  const { grupos, nProximas, nAnteriores } = (() => {
    const proximas = appointments.filter((a) => (a.fecha || '') >= hoy);
    const anteriores = appointments.filter((a) => (a.fecha || '') < hoy);
    const base = alcance === 'proximas' ? proximas : alcance === 'anteriores' ? anteriores : appointments;
    const orden = alcance === 'anteriores' ? -1 : 1;
    const ordenadas = [...base].sort((a, b) => {
      // Días: los anteriores del más reciente al más antiguo; dentro del día, siempre por hora
      if (a.fecha !== b.fecha) return orden * ((a.fecha || '') < (b.fecha || '') ? -1 : 1);
      return (citaTimestamp(a) || 0) - (citaTimestamp(b) || 0);
    });
    const map = new Map<string, CitaVista[]>();
    for (const a of ordenadas) {
      const k = a.fecha || 'Sin fecha';
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(a);
    }
    return { grupos: [...map.entries()], nProximas: proximas.length, nAnteriores: anteriores.length };
  })();

  const tabs: Array<{ key: Alcance; label: string; n: number }> = [
    { key: 'proximas', label: 'Próximas', n: nProximas },
    { key: 'anteriores', label: 'Anteriores', n: nAnteriores },
    { key: 'todas', label: 'Todas', n: appointments.length },
  ];

  return (
    <div>
      <div className="flex items-center gap-1 p-1 bg-gray-100 rounded-xl w-full sm:w-auto sm:inline-flex mb-4" role="tablist" aria-label="Qué citas mostrar">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={alcance === t.key}
            onClick={() => setAlcance(t.key)}
            className={`flex-1 sm:flex-none px-3 sm:px-4 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              alcance === t.key ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            {t.label} <span className="text-gray-400 font-medium">{t.n}</span>
          </button>
        ))}
      </div>

      {grupos.length === 0 ? (
        <div className="text-center py-14 rounded-2xl border border-dashed border-gray-200">
          <div className="w-14 h-14 flex items-center justify-center bg-sky-50 text-sky-600 rounded-full mx-auto mb-3 text-2xl">
            <i className="ri-calendar-line"></i>
          </div>
          <h3 className="text-sm font-bold text-gray-900">No hay citas</h3>
          <p className="text-sm text-gray-500 mt-1">
            {alcance === 'proximas' ? 'No hay citas desde hoy con estos filtros.' : 'No hay citas con estos filtros.'}
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Cabecera de columnas (solo tablet y ordenador) */}
          <div className="hidden xl:grid grid-cols-[64px_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.3fr)_auto] gap-4 px-5 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
            <span>Hora</span>
            <span>Paciente y tratamiento</span>
            <span>Especialista</span>
            <span>Estado</span>
            <span className="w-[116px]"></span>
          </div>

          {grupos.map(([fecha, citas]) => {
            const { etiqueta, larga } = tituloDia(fecha, hoy, manana, ayer);
            const esHoy = fecha === hoy;
            return (
              <section key={fecha} aria-label={`${etiqueta ? `${etiqueta}, ` : ''}${larga}`}>
                <div className="flex items-baseline justify-between gap-2 mb-2 px-1">
                  <h3 className="text-sm font-bold text-gray-900">
                    {etiqueta && (
                      <span className={`mr-2 px-2 py-0.5 rounded-md text-xs font-bold normal-case ${esHoy ? 'bg-sky-500 text-white' : 'bg-gray-100 text-gray-700'}`}>{etiqueta}</span>
                    )}
                    {larga}
                  </h3>
                  <span className="text-xs text-gray-500 flex-shrink-0">{citas.length} {citas.length === 1 ? 'cita' : 'citas'}</span>
                </div>
                <div className="space-y-2">
                  {citas.map((apt) => (
                    <AppointmentRow key={apt.id} apt={apt} clinicName={clinicName} onOpen={() => onEditAppointment(apt)} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
