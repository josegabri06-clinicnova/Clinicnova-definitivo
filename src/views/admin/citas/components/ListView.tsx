import { estadosCita } from '../../../../mocks/citas';

interface ListViewProps {
  appointments: any[];
  onEditAppointment: (appointment: any) => void;
}

export default function ListView({ appointments, onEditAppointment }: ListViewProps) {
  const formatDate = (fecha: string) => {
    const date = new Date(fecha + 'T00:00:00');
    return date.toLocaleDateString('es-ES', { 
      weekday: 'short',
      day: 'numeric', 
      month: 'short',
      year: 'numeric'
    });
  };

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
    if (notasStr.includes('asistencia confirmada') || notasStr.includes('[confirmed_attendance]')) {
      return false;
    }
    try {
      const timePart = apt.hora ? `${apt.hora}:00` : '10:00:00';
      const apptTime = new Date(`${apt.fecha}T${timePart}`).getTime();
      const now = Date.now();
      const in48h = now + 48 * 60 * 60 * 1000;
      return apptTime >= now && apptTime <= in48h;
    } catch (e) {
      return false;
    }
  };

  const isConfirmedAttendance = (apt: any) => {
    const notasStr = (apt.notas || '').toLowerCase();
    return notasStr.includes('asistencia confirmada') || notasStr.includes('[confirmed_attendance]');
  };

  const sortedAppointments = [...appointments].sort((a, b) => {
    const dateA = new Date(a.fecha + 'T' + a.hora);
    const dateB = new Date(b.fecha + 'T' + b.hora);
    return dateA.getTime() - dateB.getTime();
  });

  return (
    <>
      {/* Desktop Table View */}
      <div className="hidden md:block bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Paciente
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Especialista
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Fecha y Hora
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Tipo
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Duración
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Estado y Confirmación
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Notas
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Acciones Rápidas
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {sortedAppointments.map((appointment) => {
                const cleanPhone = (appointment.telefono || '').replace(/\D/g, '');
                const waUrl = cleanPhone
                  ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
                      `Hola ${appointment.pacienteNombre}, nos comunicamos de Clínica ClinicNova para confirmar tu asistencia a la cita programada para el ${appointment.fecha} a las ${appointment.hora}. ¿Nos confirmas que asistirás?`
                    )}`
                  : '';
                const telUrl = appointment.telefono ? `tel:${appointment.telefono}` : '';
                const noShow = isNoShowRisk(appointment);
                const confirmed = isConfirmedAttendance(appointment);

                return (
                  <tr key={appointment.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        <img
                          src={appointment.pacienteFoto}
                          alt={appointment.pacienteNombre}
                          className="w-10 h-10 rounded-full object-cover"
                        />
                        <div>
                          <div className="font-medium text-gray-900 text-sm">
                            {appointment.pacienteNombre}
                          </div>
                          {appointment.telefono && (
                            <div className="text-xs text-gray-400">
                              {appointment.telefono}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${appointment.doctor_palette?.dot || 'bg-sky-500'}`}></span>
                        <div>
                          <div className="font-semibold text-gray-900 text-sm">
                            {appointment.doctor_name || 'Dr. Especialista'}
                          </div>
                          <div className="text-[11px] text-gray-500">
                            {appointment.doctor_especialidad || 'Odontología General'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900">{formatDate(appointment.fecha)}</div>
                      <div className="text-xs text-gray-500">{appointment.hora}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900">{appointment.tipo}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-600">{appointment.duracion} min</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex flex-col gap-1.5 items-start">
                        <span className={`px-2.5 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs ${getStatusColor(appointment.estado)}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${getDotColor(appointment.estado)}`}></span>
                          {getStatusLabel(appointment.estado)}
                        </span>
                        {noShow && (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse"></span>
                            ⚠️ Sin confirmar (Riesgo No-Show)
                          </span>
                        )}
                        {confirmed && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <i className="ri-whatsapp-fill text-emerald-500"></i>
                            Confirmada por WhatsApp
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-sm text-gray-600 max-w-xs truncate" title={appointment.notas}>
                        {appointment.notas || '-'}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-8 h-8 flex items-center justify-center text-[#25D366] hover:bg-[#25D366]/10 rounded-lg transition-colors cursor-pointer"
                            title="Abrir chat de WhatsApp para confirmar cita"
                          >
                            <i className="ri-whatsapp-line text-lg"></i>
                          </a>
                        )}
                        {telUrl && (
                          <a
                            href={telUrl}
                            className="w-8 h-8 flex items-center justify-center text-sky-600 hover:bg-sky-50 rounded-lg transition-colors cursor-pointer"
                            title="Llamar al paciente por teléfono"
                          >
                            <i className="ri-phone-line text-lg"></i>
                          </a>
                        )}
                        <button
                          onClick={() => onEditAppointment(appointment)}
                          className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-sky-600 hover:bg-sky-50 rounded-lg transition-colors cursor-pointer"
                          title="Editar detalles de la cita"
                        >
                          <i className="ri-edit-line text-lg"></i>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {sortedAppointments.length === 0 && (
          <div className="text-center py-12">
            <div className="w-16 h-16 flex items-center justify-center bg-gray-100 rounded-full mx-auto mb-4">
              <i className="ri-calendar-line text-2xl text-gray-400"></i>
            </div>
            <h3 className="text-sm font-medium text-gray-900 mb-1">No hay citas</h3>
            <p className="text-sm text-gray-500">No se encontraron citas con los filtros seleccionados</p>
          </div>
        )}
      </div>

      {/* Mobile Card View */}
      <div className="md:hidden space-y-3">
        {sortedAppointments.length === 0 ? (
          <div className="text-center py-12">
            <div className="w-16 h-16 flex items-center justify-center bg-gray-100 rounded-full mx-auto mb-4">
              <i className="ri-calendar-line text-2xl text-gray-400"></i>
            </div>
            <h3 className="text-sm font-medium text-gray-900 mb-1">No hay citas</h3>
            <p className="text-sm text-gray-500">No se encontraron citas con los filtros seleccionados</p>
          </div>
        ) : (
          sortedAppointments.map((appointment) => {
            const cleanPhone = (appointment.telefono || '').replace(/\D/g, '');
            const waUrl = cleanPhone
              ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
                  `Hola ${appointment.pacienteNombre}, nos comunicamos de Clínica ClinicNova para confirmar tu asistencia a la cita del ${appointment.fecha} a las ${appointment.hora}.`
                )}`
              : '';
            const telUrl = appointment.telefono ? `tel:${appointment.telefono}` : '';
            const noShow = isNoShowRisk(appointment);
            const confirmed = isConfirmedAttendance(appointment);

            return (
              <div
                key={appointment.id}
                className={`bg-white border rounded-xl p-4 transition-all shadow-xs ${
                  noShow ? 'border-rose-300 ring-1 ring-rose-200' : 'border-gray-200'
                }`}
              >
                {/* Header: Patient + Status */}
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <img
                      src={appointment.pacienteFoto}
                      alt={appointment.pacienteNombre}
                      className="w-12 h-12 rounded-full object-cover flex-shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-gray-900 text-sm truncate">
                        {appointment.pacienteNombre}
                      </div>
                      <div className="text-xs text-gray-500 mt-0.5">{appointment.tipo}</div>
                      {appointment.telefono && (
                        <div className="text-xs text-gray-400 mt-0.5">{appointment.telefono}</div>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 shadow-2xs ${getStatusColor(appointment.estado)}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${getDotColor(appointment.estado)}`}></span>
                      {getStatusLabel(appointment.estado)}
                    </span>
                    {noShow && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse"></span>
                        Riesgo No-Show
                      </span>
                    )}
                    {confirmed && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <i className="ri-whatsapp-fill text-emerald-500"></i>
                        Confirmada
                      </span>
                    )}
                  </div>
                </div>

                {/* Especialista asignado */}
                <div className="flex items-center justify-between px-3 py-2 bg-gray-50 rounded-lg mb-3 text-xs border border-gray-100">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`w-2 h-2 rounded-full flex-shrink-0 ${appointment.doctor_palette?.dot || 'bg-sky-500'}`}></span>
                    <span className="font-semibold text-gray-800 truncate">{appointment.doctor_name || 'Dr. Especialista'}</span>
                  </div>
                  <span className="text-[11px] text-gray-500 font-medium truncate ml-2">
                    {appointment.doctor_especialidad || 'Odontología'}
                  </span>
                </div>

                {/* Date, Time, Duration */}
                <div className="grid grid-cols-2 gap-3 mb-3">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 flex items-center justify-center bg-gray-100 rounded-lg flex-shrink-0">
                      <i className="ri-calendar-line text-sm text-gray-600"></i>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs text-gray-500">Fecha</div>
                      <div className="text-sm font-medium text-gray-900 truncate">{formatDate(appointment.fecha)}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 flex items-center justify-center bg-gray-100 rounded-lg flex-shrink-0">
                      <i className="ri-time-line text-sm text-gray-600"></i>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs text-gray-500">Hora</div>
                      <div className="text-sm font-medium text-gray-900">{appointment.hora}</div>
                    </div>
                  </div>
                </div>

                {/* Duration */}
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-8 h-8 flex items-center justify-center bg-gray-100 rounded-lg flex-shrink-0">
                    <i className="ri-timer-line text-sm text-gray-600"></i>
                  </div>
                  <div>
                    <div className="text-xs text-gray-500">Duración</div>
                    <div className="text-sm font-medium text-gray-900">{appointment.duracion} minutos</div>
                  </div>
                </div>

                {/* Notes */}
                {appointment.notas && (
                  <div className="pt-2 pb-2 border-t border-gray-100">
                    <div className="text-xs text-gray-500 mb-1">Notas</div>
                    <div className="text-sm text-gray-700 line-clamp-2">{appointment.notas}</div>
                  </div>
                )}

                {/* Quick Actions Footer */}
                <div className="mt-3 pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 bg-[#25D366]/10 text-[#25D366] hover:bg-[#25D366]/20 font-medium rounded-lg text-xs flex items-center gap-1.5 transition-colors"
                      >
                        <i className="ri-whatsapp-fill text-sm"></i>
                        WhatsApp
                      </a>
                    )}
                    {telUrl && (
                      <a
                        href={telUrl}
                        className="px-2.5 py-1.5 bg-sky-50 text-sky-600 hover:bg-sky-100 font-medium rounded-lg text-xs flex items-center gap-1.5 transition-colors"
                      >
                        <i className="ri-phone-fill text-sm"></i>
                        Llamar
                      </a>
                    )}
                  </div>
                  <button
                    onClick={() => onEditAppointment(appointment)}
                    className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <i className="ri-edit-line text-sm"></i>
                    Editar
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </>
  );
}