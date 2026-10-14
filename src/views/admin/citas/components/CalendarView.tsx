import { useState } from 'react';
import { estadosCita } from '../../../../mocks/citas';

interface CalendarViewProps {
  appointments: any[];
  onEditAppointment: (appointment: any) => void;
}

export default function CalendarView({ appointments, onEditAppointment }: CalendarViewProps) {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

  const getDaysInMonth = (date: Date) => {
    const year = date.getFullYear();
    const month = date.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    const startingDayOfWeek = firstDay.getDay();
    return { daysInMonth, startingDayOfWeek, year, month };
  };

  const { daysInMonth, startingDayOfWeek, year, month } = getDaysInMonth(currentDate);

  const previousMonth = () => {
    setSelectedDay(null);
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1));
  };

  const nextMonth = () => {
    setSelectedDay(null);
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1));
  };

  const getAppointmentsForDay = (day: number) => {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return appointments.filter(apt => apt.fecha === dateStr);
  };

  const monthNames = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const dayNames = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const dayNamesLong = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

  const getStatusColor = (estado: string) => {
    const statusObj = estadosCita.find(e => e.value.toLowerCase() === (estado || '').toLowerCase());
    return statusObj?.color || 'bg-gray-100 text-gray-800 border border-gray-200';
  };

  const getStatusLabel = (estado: string) => {
    const statusObj = estadosCita.find(e => e.value.toLowerCase() === (estado || '').toLowerCase());
    return statusObj?.label || estado;
  };

  const getDotColor = (estado: string) => {
    const statusObj = estadosCita.find(e => e.value.toLowerCase() === (estado || '').toLowerCase());
    return statusObj?.dotColor || 'bg-gray-400';
  };

  const isNoShowRisk = (apt: any) => {
    if (!apt.fecha) return false;
    const norm = (apt.estado || '').toLowerCase();
    if (norm === 'cancelada' || norm === 'completada' || norm === 'no show') return false;
    const notasStr = (apt.notas || '').toLowerCase();
    if (notasStr.includes('asistencia confirmada') || notasStr.includes('[confirmed_attendance]')) return false;
    try {
      const timePart = apt.hora ? `${apt.hora}:00` : '10:00:00';
      const apptTime = new Date(`${apt.fecha}T${timePart}`).getTime();
      const now = Date.now();
      const in48h = now + 48 * 60 * 60 * 1000;
      return apptTime >= now && apptTime <= in48h;
    } catch {
      return false;
    }
  };

  const selectedDayAppointments = selectedDay ? getAppointmentsForDay(selectedDay) : [];
  const selectedDate = selectedDay ? new Date(year, month, selectedDay) : null;

  return (
    <>
      <div className="flex gap-4">
        {/* Calendar */}
        <div className={`bg-white rounded-xl border border-gray-200 transition-all duration-300 ${selectedDay ? 'hidden md:block md:flex-1' : 'w-full'}`}>
          <div className="p-4 md:p-6 border-b border-gray-200">
            <div className="flex items-center justify-between">
              <h2 className="text-lg md:text-xl font-semibold text-gray-900">
                {monthNames[month]} {year}
              </h2>
              <div className="flex gap-2">
                <button
                  onClick={previousMonth}
                  className="min-w-[44px] min-h-[44px] w-11 h-11 md:w-9 md:h-9 flex items-center justify-center border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors cursor-pointer"
                >
                  <i className="ri-arrow-left-s-line text-lg"></i>
                </button>
                <button
                  onClick={nextMonth}
                  className="min-w-[44px] min-h-[44px] w-11 h-11 md:w-9 md:h-9 flex items-center justify-center border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors cursor-pointer"
                >
                  <i className="ri-arrow-right-s-line text-lg"></i>
                </button>
              </div>
            </div>
          </div>

          <div className="p-3 md:p-6 overflow-x-auto">
            <div className="min-w-[280px]">
              <div className="grid grid-cols-7 gap-1 md:gap-2 mb-2">
                {dayNames.map((day) => (
                  <div key={day} className="text-center text-xs md:text-sm font-medium text-gray-600 py-2">
                    {day}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1 md:gap-2">
                {Array.from({ length: startingDayOfWeek }).map((_, index) => (
                  <div key={`empty-${index}`} className="aspect-square" />
                ))}

                {Array.from({ length: daysInMonth }).map((_, index) => {
                  const day = index + 1;
                  const dayAppointments = getAppointmentsForDay(day);
                  const isToday = new Date().getDate() === day &&
                    new Date().getMonth() === month &&
                    new Date().getFullYear() === year;
                  const isSelected = selectedDay === day;

                  return (
                    <div
                      key={day}
                      onClick={() => setSelectedDay(isSelected ? null : day)}
                      className={`aspect-square min-h-[44px] border rounded-lg p-1.5 md:p-2 cursor-pointer transition-all duration-150 ${
                        isSelected
                          ? 'bg-gray-900 border-gray-900'
                          : isToday
                          ? 'bg-sky-50 border-sky-300 hover:border-sky-400'
                          : 'bg-white border-gray-200 hover:border-gray-400 hover:bg-gray-50'
                      }`}
                    >
                      <div className={`text-xs md:text-sm font-medium mb-0.5 md:mb-1 ${
                        isSelected ? 'text-white' : isToday ? 'text-sky-600' : 'text-gray-900'
                      }`}>
                        {day}
                      </div>
                      <div className="space-y-1">
                        {dayAppointments.slice(0, 3).map((apt) => {
                          const docNameShort = (apt.doctor_name || '').replace(/^(Dr\.|Dra\.|👨‍⚕️|👩‍⚕️)\s*/, '');
                          return (
                            <button
                              key={apt.id}
                              onClick={(e) => { e.stopPropagation(); onEditAppointment(apt); }}
                              className={`w-full text-left px-1.5 py-0.5 rounded-md text-[10px] md:text-xs truncate transition-all cursor-pointer flex items-center gap-1 font-medium shadow-2xs border ${
                                isSelected ? 'bg-white/20 text-white border-transparent' : getStatusColor(apt.estado)
                              }`}
                              title={`${apt.hora} · ${apt.pacienteNombre} (${apt.doctor_name || 'Dr. Especialista'})`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${isSelected ? 'bg-white' : (apt.doctor_palette?.dot || getDotColor(apt.estado))}`}></span>
                              <span className="font-bold flex-shrink-0">{apt.hora}</span>
                              <span className="truncate">{apt.pacienteNombre.split(' ')[0]}</span>
                              {docNameShort && (
                                <span className="hidden lg:inline text-[9px] opacity-80 truncate ml-auto font-normal">
                                  {docNameShort.split(' ')[0]}
                                </span>
                              )}
                            </button>
                          );
                        })}
                        {dayAppointments.length > 3 && (
                          <div className={`text-[10px] md:text-xs px-1.5 font-medium ${isSelected ? 'text-white/80' : 'text-gray-500'}`}>
                            +{dayAppointments.length - 3} más
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Day Detail Panel - Full width on mobile, sidebar on desktop */}
        {selectedDay && selectedDate && (
          <>
            {/* Mobile: Full screen overlay */}
            <div className="md:hidden fixed inset-0 bg-white z-50 flex flex-col overflow-hidden animate-fade-in">
              {/* Header */}
              <div className="p-4 border-b border-gray-200 flex items-center justify-between flex-shrink-0">
                <div>
                  <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">
                    {dayNamesLong[selectedDate.getDay()]}
                  </p>
                  <h3 className="text-lg font-bold text-gray-900 mt-0.5">
                    {selectedDay} de {monthNames[month]}
                  </h3>
                </div>
                <button
                  onClick={() => setSelectedDay(null)}
                  className="min-w-[44px] min-h-[44px] w-11 h-11 flex items-center justify-center rounded-lg hover:bg-gray-100 transition-colors cursor-pointer text-gray-400 hover:text-gray-600"
                >
                  <i className="ri-close-line text-xl"></i>
                </button>
              </div>

              {/* Count badge */}
              <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex-shrink-0">
                <span className="text-sm text-gray-600">
                  <span className="font-semibold text-gray-900">{selectedDayAppointments.length}</span>{' '}
                  {selectedDayAppointments.length === 1 ? 'cita programada' : 'citas programadas'}
                </span>
              </div>

              {/* Appointments list */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {selectedDayAppointments.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <div className="w-16 h-16 flex items-center justify-center bg-gray-100 rounded-full mb-3">
                      <i className="ri-calendar-line text-2xl text-gray-400"></i>
                    </div>
                    <p className="text-sm font-medium text-gray-500">Sin citas este día</p>
                  </div>
                ) : (
                  selectedDayAppointments
                    .sort((a, b) => a.hora.localeCompare(b.hora))
                    .map((apt) => (
                      <button
                        key={apt.id}
                        onClick={() => onEditAppointment(apt)}
                        className="w-full text-left bg-white border border-gray-200 rounded-xl p-4 hover:border-sky-400 hover:shadow-sm transition-all duration-150 cursor-pointer group space-y-3"
                      >
                        {/* Time + status */}
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-sky-600 font-bold text-sm">
                            <i className="ri-time-line text-sm"></i>
                            <span>{apt.hora} h</span>
                          </div>
                          <span className={`text-xs px-2.5 py-1 rounded-full font-semibold flex items-center gap-1.5 ${getStatusColor(apt.estado)}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${getDotColor(apt.estado)}`}></span>
                            {getStatusLabel(apt.estado)}
                          </span>
                        </div>

                        {/* Patient */}
                        <div className="flex items-center gap-3">
                          <img
                            src={apt.pacienteFoto || `https://ui-avatars.com/api/?name=${encodeURIComponent(apt.pacienteNombre)}&background=0EA5E9&color=fff`}
                            alt={apt.pacienteNombre}
                            className="w-9 h-9 rounded-full object-cover border border-gray-200 flex-shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <span className="text-sm font-semibold text-gray-900 block truncate group-hover:text-sky-600 transition-colors">
                              {apt.pacienteNombre}
                            </span>
                            <span className="text-xs text-gray-500 truncate block">
                              {apt.tipo}
                            </span>
                          </div>
                        </div>

                        {/* Alerta si está en Riesgo No-Show */}
                        {isNoShowRisk(apt) && (
                          <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center justify-between text-xs font-semibold">
                            <span className="flex items-center gap-1.5 text-[11px]">
                              <i className="ri-alarm-warning-fill text-rose-600 text-sm"></i>
                              🚨 Riesgo No-Show (48h sin confirmar)
                            </span>
                            <span className="text-[10px] text-rose-700 bg-rose-100 px-2 py-0.5 rounded font-bold">
                              Confirmar 📲
                            </span>
                          </div>
                        )}

                        {/* Especialista asignado */}
                        <div className="flex items-center justify-between pt-2 border-t border-gray-100 text-xs">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${apt.doctor_palette?.dot || 'bg-sky-500'}`}></span>
                            <span className="font-semibold text-gray-800 truncate">{apt.doctor_name || 'Dr. Especialista'}</span>
                          </div>
                          <span className="text-[11px] text-gray-400 font-medium flex-shrink-0">{apt.duracion || 30} min</span>
                        </div>

                        <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-xs text-gray-400 group-hover:text-sky-600 transition-colors">
                          <span className="font-medium">Abrir Ficha Ejecutiva</span>
                          <i className="ri-arrow-right-line text-sm"></i>
                        </div>
                      </button>
                    ))
                )}
              </div>
            </div>

            {/* Desktop: Sidebar */}
            <div className="hidden md:block w-80 bg-white rounded-xl border border-gray-200 flex-col overflow-hidden animate-fade-in">
              {/* Header */}
              <div className="p-5 border-b border-gray-200 flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">
                    {dayNamesLong[selectedDate.getDay()]}
                  </p>
                  <h3 className="text-lg font-bold text-gray-900 mt-0.5">
                    {selectedDay} de {monthNames[month]}
                  </h3>
                </div>
                <button
                  onClick={() => setSelectedDay(null)}
                  className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 transition-colors cursor-pointer text-gray-400 hover:text-gray-600"
                >
                  <i className="ri-close-line text-lg"></i>
                </button>
              </div>

              {/* Count badge */}
              <div className="px-5 py-3 bg-gray-50 border-b border-gray-200">
                <span className="text-sm text-gray-600">
                  <span className="font-semibold text-gray-900">{selectedDayAppointments.length}</span>{' '}
                  {selectedDayAppointments.length === 1 ? 'cita programada' : 'citas programadas'}
                </span>
              </div>

              {/* Appointments list */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {selectedDayAppointments.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <div className="w-12 h-12 flex items-center justify-center bg-gray-100 rounded-full mb-3">
                      <i className="ri-calendar-line text-xl text-gray-400"></i>
                    </div>
                    <p className="text-sm font-medium text-gray-500">Sin citas este día</p>
                  </div>
                ) : (
                  selectedDayAppointments
                    .sort((a, b) => a.hora.localeCompare(b.hora))
                    .map((apt) => (
                      <button
                        key={apt.id}
                        onClick={() => onEditAppointment(apt)}
                        className="w-full text-left bg-white border border-gray-200 rounded-xl p-3.5 hover:border-sky-400 hover:shadow-md transition-all duration-150 cursor-pointer group space-y-2.5"
                      >
                        {/* Time + status */}
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5 text-sky-600 font-bold text-xs">
                            <i className="ri-time-line text-xs"></i>
                            <span>{apt.hora} h</span>
                          </div>
                          <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold flex items-center gap-1 ${getStatusColor(apt.estado)}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${getDotColor(apt.estado)}`}></span>
                            {getStatusLabel(apt.estado)}
                          </span>
                        </div>

                        {/* Patient info */}
                        <div className="flex items-center gap-2.5">
                          <img
                            src={apt.pacienteFoto || `https://ui-avatars.com/api/?name=${encodeURIComponent(apt.pacienteNombre)}&background=0EA5E9&color=fff`}
                            alt={apt.pacienteNombre}
                            className="w-8 h-8 rounded-full object-cover border border-gray-200 flex-shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-gray-900 truncate group-hover:text-sky-600 transition-colors">
                              {apt.pacienteNombre}
                            </p>
                            <p className="text-xs text-gray-500 truncate flex items-center gap-1">
                              <i className="ri-stethoscope-line text-[10px]"></i>
                              {apt.tipo}
                            </p>
                          </div>
                        </div>

                        {/* Alerta si está en Riesgo No-Show */}
                        {isNoShowRisk(apt) && (
                          <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center justify-between text-xs font-semibold">
                            <span className="flex items-center gap-1.5 text-[11px]">
                              <i className="ri-alarm-warning-fill text-rose-600 text-sm"></i>
                              🚨 Riesgo No-Show (48h sin confirmar)
                            </span>
                            <span className="text-[10px] text-rose-700 bg-rose-100 px-2 py-0.5 rounded font-bold">
                              Confirmar 📲
                            </span>
                          </div>
                        )}

                        {/* Especialista asignado */}
                        <div className="flex items-center justify-between pt-2 border-t border-gray-100 text-xs">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${apt.doctor_palette?.dot || 'bg-sky-500'}`}></span>
                            <span className="font-semibold text-gray-800 truncate">{apt.doctor_name || 'Dr. Especialista'}</span>
                          </div>
                          <span className="text-[11px] text-gray-400 font-medium flex-shrink-0">{apt.duracion || 30} min</span>
                        </div>

                        <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-xs text-gray-400 group-hover:text-sky-600 transition-colors">
                          <span className="font-medium">Abrir Ficha</span>
                          <i className="ri-arrow-right-line text-sm"></i>
                        </div>
                      </button>
                    ))
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}