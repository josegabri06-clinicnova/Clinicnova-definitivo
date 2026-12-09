import { useState } from 'react';
import AppointmentRow, { CitaVista } from './AppointmentRow';
import { getEstadoCita, isAsistenciaSinConfirmar, citaTimestamp, fechaLocalISO } from '@/lib/estados-cita';

interface CalendarViewProps {
  appointments: CitaVista[];
  onEditAppointment: (appointment: CitaVista) => void;
  onCreateAppointment?: (dateStr?: string) => void;
  clinicName: string;
}

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
// Semana española: empieza en lunes
const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MAX_CHIPS = 2;

export default function CalendarView({ appointments, onEditAppointment, onCreateAppointment, clinicName }: CalendarViewProps) {
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [selectedDay, setSelectedDay] = useState<number>(() => new Date().getDate());

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const offset = (new Date(year, month, 1).getDay() + 6) % 7; // 0 = lunes
  const hoyISO = fechaLocalISO();

  const iso = (day: number) => `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const citasDe = (day: number) =>
    appointments.filter((a) => a.fecha === iso(day)).sort((a, b) => (citaTimestamp(a) || 0) - (citaTimestamp(b) || 0));

  const irAMes = (delta: number) => {
    const d = new Date(year, month + delta, 1);
    setCurrentDate(d);
    const esActual = d.getFullYear() === new Date().getFullYear() && d.getMonth() === new Date().getMonth();
    setSelectedDay(esActual ? new Date().getDate() : 1);
  };

  const day = Math.min(selectedDay, daysInMonth);
  const citasDia = citasDe(day);
  const fechaSel = new Date(year, month, day);
  const tituloTxt = fechaSel.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  const tituloSel = tituloTxt.charAt(0).toUpperCase() + tituloTxt.slice(1);

  const agendaDia = (
    <div>
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold text-sky-600 uppercase tracking-wider">
            {iso(day) === hoyISO ? 'Hoy' : 'Día seleccionado'}
          </p>
          <h3 className="text-base font-bold text-gray-900 truncate">{tituloSel}</h3>
        </div>
        <button
          type="button"
          onClick={() => onCreateAppointment?.(iso(day))}
          className="px-3 py-2 bg-sky-500 hover:bg-sky-600 text-white text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer flex-shrink-0"
        >
          <i className="ri-add-line"></i> Cita
        </button>
      </div>
      {citasDia.length === 0 ? (
        <div className="py-8 px-4 rounded-xl border border-dashed border-gray-200 text-center">
          <p className="text-sm font-semibold text-gray-700">Sin citas este día</p>
          <button
            type="button"
            onClick={() => onCreateAppointment?.(iso(day))}
            className="mt-3 text-sm font-semibold text-sky-600 hover:text-sky-700 cursor-pointer"
          >
            + Agendar una cita
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {citasDia.map((apt) => (
            <AppointmentRow key={apt.id} apt={apt} compact clinicName={clinicName} onOpen={() => onEditAppointment(apt)} />
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="flex flex-col xl:flex-row gap-4 xl:items-start">
      <div className="bg-white rounded-2xl border border-gray-200 w-full xl:flex-1 min-w-0">
        <div className="p-3 sm:p-4 border-b border-gray-100 flex items-center justify-between gap-2">
          <h2 className="text-base md:text-lg font-bold text-gray-900">{MESES[month]} {year}</h2>
          <div className="flex gap-1.5">
            <button onClick={() => irAMes(-1)} className="w-10 h-10 flex items-center justify-center border border-gray-200 rounded-lg hover:bg-gray-50 cursor-pointer" aria-label="Mes anterior">
              <i className="ri-arrow-left-s-line text-lg"></i>
            </button>
            <button
              onClick={() => { const n = new Date(); setCurrentDate(n); setSelectedDay(n.getDate()); }}
              className="px-3 h-10 flex items-center border border-gray-200 rounded-lg hover:bg-gray-50 text-xs font-bold cursor-pointer"
            >
              Hoy
            </button>
            <button onClick={() => irAMes(1)} className="w-10 h-10 flex items-center justify-center border border-gray-200 rounded-lg hover:bg-gray-50 cursor-pointer" aria-label="Mes siguiente">
              <i className="ri-arrow-right-s-line text-lg"></i>
            </button>
          </div>
        </div>

        <div className="p-2 sm:p-4">
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5 mb-1.5">
            {DIAS.map((d) => (
              <div key={d} className="text-center text-[11px] font-bold text-gray-400 uppercase tracking-wider py-1">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {Array.from({ length: offset }).map((_, i) => <div key={`e${i}`} />)}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const d = i + 1;
              const citas = citasDe(d);
              const activas = citas.filter((a) => !['cancelada'].includes((a.estado || '').toLowerCase()));
              const esHoy = iso(d) === hoyISO;
              const sel = d === day;
              const riesgo = citas.some((a) => isAsistenciaSinConfirmar(a));
              return (
                <div
                  key={d}
                  role="button"
                  tabIndex={0}
                  aria-label={`${d} de ${MESES[month]}: ${citas.length} citas`}
                  aria-pressed={sel}
                  onClick={() => setSelectedDay(d)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedDay(d); } }}
                  className={`group relative rounded-lg border text-left cursor-pointer transition-colors overflow-hidden h-12 sm:h-16 lg:h-[104px] p-1 sm:p-1.5 flex flex-col focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                    sel ? 'border-sky-500 bg-sky-50 ring-1 ring-sky-500' : esHoy ? 'border-sky-300 bg-white' : 'border-gray-200 bg-white hover:bg-gray-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-xs sm:text-sm font-bold w-6 h-6 rounded-full flex items-center justify-center ${esHoy ? 'bg-sky-500 text-white' : 'text-gray-800'}`}>{d}</span>
                    {riesgo && <span className="w-2 h-2 rounded-full bg-rose-500" title="Citas sin confirmar asistencia"></span>}
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onCreateAppointment?.(iso(d)); }}
                      className="hidden lg:flex w-6 h-6 rounded-md items-center justify-center text-sky-600 bg-sky-50 opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-pointer"
                      aria-label={`Nueva cita el ${d}`}
                    >
                      <i className="ri-add-line"></i>
                    </button>
                  </div>

                  {/* Móvil y tablet: número de citas */}
                  {citas.length > 0 && (
                    <div className="lg:hidden mt-auto flex justify-center">
                      <span className={`text-[10px] sm:text-[11px] font-bold px-1.5 rounded-full ${sel ? 'bg-sky-500 text-white' : 'bg-gray-100 text-gray-700'}`}>
                        {activas.length || citas.length}
                      </span>
                    </div>
                  )}

                  {/* Ordenador: primeras citas + "N más" */}
                  <div className="hidden lg:flex flex-col gap-0.5 mt-1 min-h-0">
                    {citas.slice(0, MAX_CHIPS).map((a) => {
                      const e = getEstadoCita(a.estado);
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={(ev) => { ev.stopPropagation(); onEditAppointment(a); }}
                          title={`${a.hora} · ${a.pacienteNombre} · ${e.label}`}
                          className={`w-full text-left px-1.5 py-0.5 rounded text-[11px] flex items-center gap-1 truncate cursor-pointer ${e.color}`}
                        >
                          <span className="font-bold flex-shrink-0">{a.hora}</span>
                          <span className="truncate">{a.pacienteNombre.split(' ')[0]}</span>
                        </button>
                      );
                    })}
                    {citas.length > MAX_CHIPS && (
                      <span className="text-[11px] font-semibold text-gray-500 px-1.5">+{citas.length - MAX_CHIPS} más</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Móvil, tablet y portátil: la agenda del día va debajo del calendario */}
        <div className="xl:hidden border-t border-gray-100 p-3 sm:p-4 bg-gray-50/60 rounded-b-2xl">{agendaDia}</div>
      </div>

      {/* Pantallas grandes: panel lateral */}
      <aside className="hidden xl:block w-96 flex-shrink-0 bg-white rounded-2xl border border-gray-200 p-4 sticky top-4">{agendaDia}</aside>
    </div>
  );
}
