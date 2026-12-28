import { DateTime } from 'luxon';
import { duracionReal } from '@/lib/adelanto';
import { apiFetch } from '@/utils/api-client';
import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../../../lib/supabase';
import { ESTADOS_CITA, getEstadoCita, isAsistenciaSinConfirmar, AVISOS_ASISTENCIA } from '@/lib/estados-cita';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { useDoctorSession } from '../../../context/DoctorSessionContext';
import { getViewCache, setViewCache } from '@/utils/view-cache';
import Rentabilidad from './components/Rentabilidad';
import RevisionAdelanto from './components/RevisionAdelanto';
import AppointmentModal from './components/AppointmentModal';
import ImportAppointmentsModal from './components/ImportAppointmentsModal';
import CalendarView from './components/CalendarView';
import ListView from './components/ListView';
import EstadosGuide from './components/EstadosGuide';

type Actividad = {
  zona: string;
  motivo: string | null;
  filas: { destino: number; verificable: boolean; profesional: number; cita: number; aceptada: boolean; activa: boolean; revisar: string }[];
};

interface CitasCachePayload {
  appointments: any[];
  doctores: any[];
  actividad: Actividad | null;
}

function horaLocal(raw: string, zona = 'Europe/Madrid') {
  const dt = DateTime.fromISO(String(raw || '').replace(' ', 'T'), { zone: zona });
  return { fechaStr: dt.toISODate() || '', hora: dt.isValid ? dt.toFormat('HH:mm') : '' };
}

type ViewType = 'calendar' | 'list';

export default function CitasPage() {
  const { user: currentUser } = useCurrentUser();
  const clinicId = currentUser.id_clinica ?? null;
  const cached = getViewCache<CitasCachePayload>(clinicId, 'citas');

  const activeClinicRef = useRef<number | null>(clinicId);
  const fetchInFlightRef = useRef(false);
  useEffect(() => {
    activeClinicRef.current = currentUser.id_clinica ?? null;
  }, [currentUser.id_clinica]);

  const { activeDoctor, isDoctorMode } = useDoctorSession();
  const [searchParams] = useSearchParams();
  const urlCitaId = searchParams.get('citaId');

  const [actividad, setActividad] = useState<Actividad | null>(cached?.actividad ?? null);
  const [appointments, setAppointments] = useState<any[]>(cached?.appointments ?? []);
  const [doctores, setDoctores] = useState<any[]>(cached?.doctores ?? []);
  const [selectedDoctorFilter, setSelectedDoctorFilter] = useState<string>('all');
  const [loading, setLoading] = useState<boolean>(!cached);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [currentView, setCurrentViewState] = useState<ViewType>(() => {
    try {
      const saved = localStorage.getItem('clinicnova_citas_vista');
      if (saved === 'list' || saved === 'calendar') return saved;
    } catch {
      // sin almacenamiento disponible
    }
    return typeof window !== 'undefined' && window.innerWidth < 768 ? 'list' : 'calendar';
  });
  const setCurrentView = (v: ViewType) => {
    setCurrentViewState(v);
    try {
      localStorage.setItem('clinicnova_citas_vista', v);
    } catch {
      /* sin almacenamiento */
    }
  };

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState<any>(null);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (isDoctorMode && activeDoctor) {
      setSelectedDoctorFilter(String(activeDoctor.id_trabajador));
    } else if (currentUser.isDoctor && !currentUser.isAdmin && currentUser.id_trabajador) {
      setSelectedDoctorFilter(String(currentUser.id_trabajador));
    } else {
      setSelectedDoctorFilter('all');
    }
  }, [isDoctorMode, activeDoctor, currentUser.isDoctor, currentUser.isAdmin, currentUser.id_trabajador]);

  const openAppointmentById = async (targetId: string | number) => {
    const idStr = targetId.toString();
    let found = appointments.find((a) => a.id === idStr || a.id_cita?.toString() === idStr);

    if (!found) {
      try {
        const { data: directCita } = await supabase
          .from('citas_generadas_v2')
          .select('*')
          .eq('id_cita', Number(idStr))
          .maybeSingle();

        if (directCita) {
          const { fechaStr, hora } = horaLocal(directCita.fecha, actividad?.zona);
          found = {
            id: directCita.id_cita.toString(),
            pacienteId: directCita.id_cliente?.toString() || '1',
            pacienteNombre: directCita.nombre_cliente || 'Sin nombre',
            pacienteFoto: '',
            fecha: fechaStr,
            hora: hora,
            tipo: directCita.motivo || 'Consulta General',
            estado: directCita.estado || 'Pendiente',
            notas: directCita.notas || '',
            duracion: duracionReal(directCita) || 30,
            telefono: directCita.telefono || '',
          };
        }
      } catch (err) {
        console.error('Error fetching appointment by ID for modal:', err);
      }
    }

    if (found) {
      if (filterStatus !== 'all' && (found.estado || '').toLowerCase() !== filterStatus.toLowerCase()) {
        setFilterStatus('all');
      }
      setSelectedAppointment(found);
      setIsModalOpen(true);
    }
  };

  useEffect(() => {
    if (urlCitaId) {
      void openAppointmentById(urlCitaId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlCitaId, appointments.length]);

  useEffect(() => {
    const handleDetailEvent = (e: any) => {
      if (e.detail?.citaId) {
        void openAppointmentById(e.detail.citaId);
      }
    };
    window.addEventListener('open-appointment-detail', handleDetailEvent);
    return () => window.removeEventListener('open-appointment-detail', handleDetailEvent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appointments]);

  useEffect(() => {
    if (!currentUser.id_clinica) return;
    const hasCache = Boolean(getViewCache<CitasCachePayload>(currentUser.id_clinica, 'citas'));
    void loadAppointments(!hasCache);

    const channel = supabase
      .channel(`realtime_admin_citas_${currentUser.id_clinica}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'citas_generadas_v2', filter: `id_clinica=eq.${currentUser.id_clinica}` },
        () => {
          void loadAppointments(false);
        }
      )
      .subscribe();

    // Respaldo rápido cada 5s cuando la app está visible (si Realtime falla por RLS/red, la agenda igual va al vuelo)
    const pollInterval = setInterval(() => {
      if (!document.hidden) {
        void loadAppointments(false);
      }
    }, 5000);

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        void loadAppointments(false);
      }
    };
    const handleWindowFocus = () => {
      void loadAppointments(false);
    };
    const handleCitasUpdated = () => {
      void loadAppointments(false);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('clinicnova:citas-updated', handleCitasUpdated);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(pollInterval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('clinicnova:citas-updated', handleCitasUpdated);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser.id_clinica]);

  const loadAppointments = async (showFullLoading = false) => {
    if (fetchInFlightRef.current && !showFullLoading) return;
    fetchInFlightRef.current = true;
    try {
      if (showFullLoading) {
        setLoading(true);
      }
      const targetClinicId = currentUser.id_clinica;
      if (!targetClinicId) return;
      const res = await apiFetch(`/api/citas/manage?clinicId=${targetClinicId}`, { cache: 'no-store' });
      const data = await res.json();
      if (targetClinicId !== activeClinicRef.current) return;

      let nextDoctores = doctores;
      if (data.success && Array.isArray(data.doctores)) {
        nextDoctores = data.doctores;
        setDoctores((prev) => {
          if (
            prev.length === data.doctores.length &&
            prev.every((d, i) => d.id_trabajador === data.doctores[i]?.id_trabajador && d.nombre === data.doctores[i]?.nombre)
          ) {
            return prev;
          }
          return data.doctores;
        });
      }

      const nextActividad = data.adelantos || null;
      setActividad(nextActividad);
      const citas = data.success ? data.citas : [];
      const normalizeStatus = (raw?: string, fin?: string) => {
        if (!raw) return 'Pendiente';
        const s = raw.trim().toLowerCase();
        if (s === 'cancelada' || s === 'cancelled') return 'Cancelada';
        if (s === 'no show' || s === 'no_show') return 'No Show';
        if (s === 'completada' || s === 'completed') return 'Completada';
        if (fin && Date.parse(fin) < Date.now()) return 'Completada';
        if (s === 'confirmada' || s === 'confirmed') return 'Confirmada';
        if (s === 'pendiente' || s === 'pending') return 'Pendiente';
        return raw.charAt(0).toUpperCase() + raw.slice(1);
      };

      const formattedAppointments = (citas || []).map((cita: any) => {
        const { fechaStr, hora } = horaLocal(cita.fecha, data.adelantos?.zona);
        return {
          id: cita.id_cita.toString(),
          id_cita: cita.id_cita,
          id_trabajador: cita.id_trabajador || 1,
          doctor: cita.doctor || cita.doctor_name || 'Dr. Especialista',
          doctor_name: cita.doctor_name || cita.doctor || 'Dr. Especialista',
          doctor_especialidad: cita.doctor_especialidad || 'Odontología General',
          doctor_palette: cita.doctor_palette,
          pacienteId: cita.id_cliente?.toString() || '1',
          pacienteNombre: cita.nombre_cliente || 'Sin nombre',
          pacienteFoto: '',
          fecha: fechaStr,
          hora: hora,
          tipo: cita.motivo || 'Consulta General',
          estado: normalizeStatus(cita.estado, cita.fecha_fin),
          notas: cita.notas || '',
          duracion: duracionReal(cita) || cita.duracion || 30,
          telefono: cita.telefono || '',
        };
      });

      setAppointments(formattedAppointments);
      setViewCache<CitasCachePayload>(targetClinicId, 'citas', {
        appointments: formattedAppointments,
        doctores: nextDoctores,
        actividad: nextActividad,
      });
    } catch (error) {
      console.error('Error al cargar citas:', error);
    } finally {
      fetchInFlightRef.current = false;
      if (showFullLoading) {
        setLoading(false);
      }
    }
  };

  const handleManualRefresh = async () => {
    try {
      setIsRefreshing(true);
      await loadAppointments(false);
      setNotificationToast({
        message: 'Citas y estados sincronizados en tiempo real.',
        type: 'info',
      });
    } catch (e) {
      console.error('Error al refrescar:', e);
    } finally {
      setTimeout(() => {
        setIsRefreshing(false);
      }, 400);
    }
  };

  const [notificationToast, setNotificationToast] = useState<{ message: string; type: 'success' | 'info' | 'error' } | null>(null);

  useEffect(() => {
    if (notificationToast) {
      const timer = setTimeout(() => {
        setNotificationToast(null);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [notificationToast]);

  const [modalInitialDate, setModalInitialDate] = useState<string | undefined>(undefined);

  const handleCreateAppointment = (dateStr?: string) => {
    setSelectedAppointment(null);
    setModalInitialDate(dateStr || undefined);
    setIsModalOpen(true);
  };

  const handleEditAppointment = (appointment: any) => {
    setSelectedAppointment(appointment);
    setModalInitialDate(undefined);
    setIsModalOpen(true);
  };

  const handleSaveAppointment = async (appointmentData: any) => {
    try {
      const action = selectedAppointment ? 'update' : 'create';
      const res = await apiFetch('/api/citas/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          id_cita: selectedAppointment?.id,
          pacienteNombre: appointmentData.pacienteNombre,
          telefono: appointmentData.telefono,
          fecha: appointmentData.fecha,
          hora: appointmentData.hora,
          tipo: appointmentData.tipo,
          estado: appointmentData.estado,
          notas: appointmentData.notas,
          duracion: appointmentData.duracion || 60,
          doctor: appointmentData.doctor || 'Dr. Jose',
          id_trabajador: appointmentData.id_trabajador,
          clinicId: currentUser?.id_clinica,
          clinicName: currentUser?.clinicaNombre || 'Clínica ClinicNova',
        }),
      });

      const result = await res.json();
      if (!result.success) {
        throw new Error(result.error || 'Error al guardar en el servidor');
      }

      if (result.whatsappSent) {
        setNotificationToast({
          message: `✅ Cita guardada y WhatsApp enviado con éxito a ${appointmentData.telefono}`,
          type: 'success',
        });
      } else {
        setNotificationToast({
          message: `✅ Cita guardada correctamente${appointmentData.telefono ? ` (Tel: ${appointmentData.telefono})` : ''}`,
          type: 'success',
        });
      }

      await loadAppointments();
    } catch (error: any) {
      console.error('Error al guardar cita:', error);
      alert('Error al guardar la cita: ' + (error.message || 'Por favor intenta de nuevo.'));
      throw error;
    }
  };

  const handleChangeStatus = async (appointmentId: string, newStatus: string) => {
    try {
      const apt = appointments.find((a) => a.id === appointmentId);
      const action = newStatus === 'Cancelada' ? 'cancel' : 'status_change';

      const res = await apiFetch('/api/citas/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          id_cita: appointmentId,
          pacienteNombre: apt?.pacienteNombre,
          telefono: apt?.telefono,
          fecha: apt?.fecha,
          hora: apt?.hora,
          tipo: apt?.tipo,
          estado: newStatus,
        }),
      });

      const result = await res.json();
      if (!result.success) {
        throw new Error(result.error || 'Error al actualizar estado en el servidor');
      }

      setAppointments((prev) =>
        prev.map((a) => (a.id === appointmentId ? { ...a, estado: newStatus } : a))
      );
      setSelectedAppointment((prev: any) =>
        prev && prev.id === appointmentId ? { ...prev, estado: newStatus } : prev
      );

      if (result.whatsappSent) {
        setNotificationToast({
          message:
            action === 'cancel'
              ? 'Cancelación notificada. Consulta el resultado en Recuperación de huecos.'
              : `Estado actualizado a "${newStatus}". Notificación enviada por WhatsApp al ${apt?.telefono}.`,
          type: 'success',
        });
      } else {
        setNotificationToast({
          message: `Estado actualizado a "${newStatus}" correctamente.`,
          type: 'info',
        });
      }

      await loadAppointments();
    } catch (error: any) {
      console.error('Error al cambiar estado:', error);
      alert('Error al cambiar el estado: ' + (error.message || 'Error de conexión'));
      await loadAppointments();
      throw error;
    }
  };

  const term = searchTerm.trim().toLowerCase();
  const baseAppointments = appointments.filter((apt) => {
    if (selectedDoctorFilter !== 'all' && String(apt.id_trabajador) !== String(selectedDoctorFilter)) return false;
    if (!term) return true;
    return (
      (apt.pacienteNombre || '').toLowerCase().includes(term) ||
      (apt.tipo || '').toLowerCase().includes(term) ||
      (apt.doctor_name || '').toLowerCase().includes(term) ||
      (apt.telefono || '').includes(term)
    );
  });

  const noShowRiskCount = baseAppointments.filter((a) => isAsistenciaSinConfirmar(a)).length;

  const filteredAppointments = baseAppointments.filter((apt) => {
    if (filterStatus === 'all') return true;
    if (filterStatus === 'noshow_risk') return isAsistenciaSinConfirmar(apt);
    return (apt.estado || '').toLowerCase() === filterStatus.toLowerCase();
  });

  const getStatusCount = (status: string) =>
    baseAppointments.filter((apt) => (apt.estado || '').toLowerCase() === status.toLowerCase()).length;

  const clinicName = currentUser?.clinicaNombre || 'la clínica';
  const selectedEstado = filterStatus !== 'all' && filterStatus !== 'noshow_risk' ? getEstadoCita(filterStatus) : null;
  const showDoctorChips = !(isDoctorMode && activeDoctor) && !(currentUser.isDoctor && !currentUser.isAdmin) && doctores.length > 1;

  if (loading) {
    return (
      <div className="space-y-3 animate-pulse max-w-[1600px] mx-auto">
        <div className="h-10 w-44 bg-slate-200/80 rounded-xl" />
        <div className="h-28 bg-white rounded-2xl border border-gray-200/80" />
        <div className="h-80 bg-white rounded-2xl border border-gray-200/80" />
      </div>
    );
  }

  const ofertas = actividad?.filas.filter((f) => selectedDoctorFilter === 'all' || String(f.profesional) === selectedDoctorFilter) || [];
  const pendientes = Array.from(new Map(ofertas.filter((f) => f.revisar).map((f) => [f.cita + '-' + f.destino + f.revisar, f])).values());
  const confirmadosCount = ofertas.filter((f) => f.aceptada).length;
  const activasCount = ofertas.filter((f) => f.activa).length;

  return (
    <div className="space-y-3 sm:space-y-4 relative max-w-[1600px] mx-auto">
      {/* Aviso flotante */}
      {notificationToast && (
        <div
          role="status"
          className={`fixed z-50 left-3 right-3 bottom-20 lg:bottom-6 sm:left-auto sm:right-6 sm:max-w-md p-3.5 rounded-2xl shadow-2xl flex items-start gap-3 border ${
            notificationToast.type === 'success' ? 'bg-gray-900 text-white border-gray-800' : 'bg-white text-gray-900 border-gray-200'
          }`}
        >
          <i className={`text-xl flex-shrink-0 ${notificationToast.type === 'success' ? 'ri-checkbox-circle-fill text-emerald-400' : 'ri-information-line text-sky-500'}`}></i>
          <p className="text-sm font-medium flex-1">{notificationToast.message}</p>
          <button type="button" onClick={() => setNotificationToast(null)} className="opacity-60 hover:opacity-100 cursor-pointer" aria-label="Cerrar aviso">
            <i className="ri-close-line text-lg"></i>
          </button>
        </div>
      )}

      {/* Cabecera compacta: título a la izquierda, acciones claras a la derecha */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900">
              {isDoctorMode ? 'Mi Agenda' : 'Citas'}
            </h1>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              En vivo
            </span>
          </div>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5 hidden sm:block">
            Agenda clínica sincronizada al instante con WhatsApp y Google Calendar.
          </p>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => setShowGuide(true)}
            className="h-10 w-10 sm:w-auto sm:px-3 rounded-xl border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 text-sm font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            title="Guía de estados"
            aria-label="Guía de estados"
          >
            <i className="ri-question-line text-lg text-sky-600"></i>
            <span className="hidden sm:inline">Estados</span>
          </button>
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            className="h-10 w-10 rounded-xl border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 flex items-center justify-center cursor-pointer disabled:opacity-60"
            title="Recargar citas"
            aria-label="Recargar citas"
          >
            <i className={`ri-refresh-line text-lg ${isRefreshing ? 'animate-spin text-sky-500' : ''}`}></i>
          </button>
          {!isDoctorMode && (
            <button
              type="button"
              onClick={() => setIsImportModalOpen(true)}
              className="h-10 w-10 lg:w-auto lg:px-3 rounded-xl border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 text-sm font-medium flex items-center justify-center gap-1.5 cursor-pointer"
              title="Importar agenda desde Excel, Gesden, Odontonet o iCal"
              aria-label="Importar agenda"
            >
              <i className="ri-file-upload-line text-lg text-emerald-600"></i>
              <span className="hidden lg:inline">Importar</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => handleCreateAppointment()}
            className="h-10 px-3 sm:px-4 rounded-xl bg-sky-600 text-white hover:bg-sky-700 font-semibold text-sm flex items-center gap-1 cursor-pointer shadow-2xs"
          >
            <i className="ri-add-line text-lg"></i>
            <span>Nueva</span>
            <span className="hidden sm:inline">cita</span>
          </button>
        </div>
      </div>

      {/* Recuperación de huecos: barra compacta de 1 línea desplegable para no empujar la agenda en móvil */}
      {actividad && (
        <details
          open={pendientes.length > 0}
          className="group rounded-2xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-xs sm:text-sm text-slate-700"
        >
          <summary className="list-none flex items-center justify-between gap-2 cursor-pointer select-none">
            <div className="flex items-center gap-2 min-w-0">
              <i className="ri-flashlight-fill text-teal-600 text-sm flex-shrink-0" />
              <span className="font-semibold text-slate-900 truncate">Anti-huecos</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border flex-shrink-0 ${
                  actividad.motivo
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-teal-50 text-teal-700 border-teal-200'
                }`}
              >
                {actividad.motivo ? 'Aviso' : 'Activa'}
              </span>
              {pendientes.length > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 flex-shrink-0">
                  {pendientes.length} por revisar
                </span>
              )}
            </div>
            <div className="flex items-center gap-2.5 flex-shrink-0 text-xs text-slate-600">
              <span>
                <b className="text-slate-900">{confirmadosCount}</b> recup.
              </span>
              <span className="hidden xs:inline sm:inline">
                <b className="text-slate-900">{activasCount}</b> abiertas
              </span>
              <i className="ri-arrow-down-s-line text-base text-slate-400 transition-transform group-open:rotate-180" />
            </div>
          </summary>

          <div className="mt-2.5 pt-2.5 border-t border-slate-100 space-y-2 text-xs sm:text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
              <span>Estado: <strong className={actividad.motivo ? 'text-amber-800' : 'text-teal-700'}>{actividad.motivo || 'Habilitada'}</strong></span>
              <span className="text-xs text-slate-400">
                Últimos 14 días{actividad.filas.length === 500 ? ' · últimas 500 ofertas' : ''}
              </span>
            </div>

            {pendientes.length > 0 && (
              <div className="space-y-2 pt-1 text-amber-900">
                <p className="font-semibold text-xs uppercase tracking-wide">Revisar en recepción ({pendientes.length})</p>
                {pendientes.map((f) => (
                  <div
                    key={currentUser.id_clinica + '-' + f.cita + '-' + f.destino + f.revisar}
                    className="rounded-xl border border-amber-200 bg-amber-50 p-3"
                  >
                    <button
                      type="button"
                      onClick={() => openAppointmentById(f.cita)}
                      className="block py-1 text-left font-medium underline underline-offset-2 cursor-pointer"
                    >
                      Cita {f.cita} · {f.revisar}
                    </button>
                    {f.verificable && (
                      <RevisionAdelanto
                        origen={f.cita}
                        destino={f.destino}
                        informar={(message, ok) => {
                          setNotificationToast({ message, type: ok ? 'success' : 'info' });
                          void loadAppointments();
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}

            {currentUser.isAdmin && !isDoctorMode && (
              <Rentabilidad key={currentUser.id_clinica} zona={actividad.zona} />
            )}
          </div>
        </details>
      )}

      {/* Barra de filtros compacta */}
      <div className="bg-white rounded-2xl border border-gray-200/90 p-2.5 sm:p-3.5 space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="flex p-1 bg-slate-100 rounded-xl flex-shrink-0" role="tablist" aria-label="Tipo de vista">
            {([
              ['list', 'Agenda', 'ri-list-check'],
              ['calendar', 'Calendario', 'ri-calendar-line'],
            ] as const).map(([v, label, icon]) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={currentView === v}
                onClick={() => setCurrentView(v)}
                className={`flex-1 sm:flex-none px-3.5 h-9 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  currentView === v ? 'bg-white text-gray-900 shadow-2xs' : 'text-gray-500 hover:text-gray-800'
                }`}
              >
                <i className={`${icon} ${currentView === v ? 'text-sky-600' : ''}`}></i>
                {label}
              </button>
            ))}
          </div>
          <div className="relative flex-1">
            <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"></i>
            <input
              type="search"
              placeholder="Buscar paciente, doctor o teléfono…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-10 sm:h-11 pl-9 pr-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-sky-500 focus:border-transparent text-sm"
            />
          </div>
        </div>

        {/* Estados en tira horizontal fluida */}
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-0.5 px-0.5" role="group" aria-label="Filtrar por estado">
          <button
            type="button"
            onClick={() => setFilterStatus('all')}
            aria-pressed={filterStatus === 'all'}
            className={`h-8 px-3 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap border cursor-pointer transition-colors ${
              filterStatus === 'all' ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            Todas <span className="opacity-60 font-medium">{baseAppointments.length}</span>
          </button>
          {ESTADOS_CITA.map((estado) => {
            const active = filterStatus.toLowerCase() === estado.value.toLowerCase();
            return (
              <button
                key={estado.value}
                type="button"
                onClick={() => setFilterStatus(active ? 'all' : estado.value)}
                aria-pressed={active}
                title={`${estado.label}: ${estado.resumen}`}
                className={`h-8 px-3 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap border cursor-pointer transition-colors flex items-center gap-1.5 ${
                  active ? `${estado.solid} border-transparent` : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${active ? 'bg-white' : estado.dotColor}`}></span>
                {estado.label} <span className="opacity-60 font-medium">{getStatusCount(estado.value)}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setFilterStatus(filterStatus === 'noshow_risk' ? 'all' : 'noshow_risk')}
            aria-pressed={filterStatus === 'noshow_risk'}
            title={AVISOS_ASISTENCIA.sinConfirmar.descripcion}
            className={`h-8 px-3 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap border cursor-pointer transition-colors flex items-center gap-1.5 ${
              filterStatus === 'noshow_risk'
                ? 'bg-rose-600 text-white border-rose-600'
                : noShowRiskCount > 0
                ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-50'
            }`}
          >
            <i className="ri-alarm-warning-line"></i>
            {AVISOS_ASISTENCIA.sinConfirmar.corto} <span className="opacity-70 font-medium">{noShowRiskCount}</span>
          </button>
        </div>

        {(selectedEstado || filterStatus === 'noshow_risk') && (
          <div className="flex items-start gap-2 text-xs sm:text-sm text-gray-600 bg-gray-50 rounded-xl px-3 py-2">
            <i className="ri-information-line text-sky-600 mt-0.5"></i>
            <p className="flex-1">
              {selectedEstado ? (
                <>
                  <b className="text-gray-900">{selectedEstado.label}:</b> {selectedEstado.descripcion}
                </>
              ) : (
                <>
                  <b className="text-gray-900">{AVISOS_ASISTENCIA.sinConfirmar.label}:</b> {AVISOS_ASISTENCIA.sinConfirmar.descripcion}
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => setFilterStatus('all')}
              className="text-xs font-semibold text-sky-700 hover:text-sky-900 whitespace-nowrap cursor-pointer"
            >
              Quitar
            </button>
          </div>
        )}

        {/* Especialistas (solo dirección con varios doctores) */}
        {showDoctorChips && (
          <div
            className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-0.5 px-0.5 border-t border-gray-100 pt-2.5"
            role="group"
            aria-label="Filtrar por especialista"
          >
            <button
              type="button"
              onClick={() => setSelectedDoctorFilter('all')}
              aria-pressed={selectedDoctorFilter === 'all'}
              className={`h-8 px-3 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap border cursor-pointer ${
                selectedDoctorFilter === 'all' ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
              }`}
            >
              Todos
            </button>
            {doctores.map((doc) => {
              const isSelected = selectedDoctorFilter === String(doc.id_trabajador);
              return (
                <button
                  key={doc.id_trabajador}
                  type="button"
                  onClick={() => setSelectedDoctorFilter(isSelected ? 'all' : String(doc.id_trabajador))}
                  aria-pressed={isSelected}
                  className={`h-8 px-3 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap border cursor-pointer flex items-center gap-1.5 ${
                    isSelected ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: doc.palette?.hex || '#0ea5e9' }}></span>
                  {doc.displayName}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Lista o Calendario */}
      <div className="bg-white rounded-2xl border border-gray-200/90 p-3 sm:p-4 md:p-5">
        {currentView === 'calendar' ? (
          <CalendarView
            appointments={filteredAppointments}
            onEditAppointment={handleEditAppointment}
            onCreateAppointment={handleCreateAppointment}
            clinicName={clinicName}
          />
        ) : (
          <ListView appointments={filteredAppointments} onEditAppointment={handleEditAppointment} clinicName={clinicName} />
        )}
      </div>

      {showGuide && <EstadosGuide onClose={() => setShowGuide(false)} />}

      <AppointmentModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSaveAppointment}
        onStatusChange={handleChangeStatus}
        appointment={selectedAppointment}
        doctores={doctores}
        initialDate={modalInitialDate}
      />

      <ImportAppointmentsModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onSuccess={() => {
          setIsImportModalOpen(false);
          void handleManualRefresh();
        }}
        doctores={doctores}
      />
    </div>
  );
}
