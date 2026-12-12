import { DateTime } from 'luxon';
import { duracionReal } from '@/lib/adelanto';
import { apiFetch } from '@/utils/api-client';
import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../../../lib/supabase';
import { ESTADOS_CITA, getEstadoCita, isAsistenciaSinConfirmar, AVISOS_ASISTENCIA } from '@/lib/estados-cita';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { useDoctorSession } from '../../../context/DoctorSessionContext';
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

function horaLocal(raw: string, zona = 'Europe/Madrid') {
  const dt = DateTime.fromISO(String(raw || '').replace(' ', 'T'), { zone: zona });
  return { fechaStr: dt.toISODate() || '', hora: dt.isValid ? dt.toFormat('HH:mm') : '' };
}

type ViewType = 'calendar' | 'list';

interface Appointment {
  id_cita: number;
  id_cliente: number;
  fecha: string;
  motivo: string;
  estado: string;
  notas: string;
  nombre_cliente: string;
  telefono: string;
  created_at: string;
  updated_at: string;
}

export default function CitasPage() {
  const { user: currentUser } = useCurrentUser();
  // Clínica para la que se piden las citas: si llega una respuesta de otra clínica (petición antigua), se descarta
  const activeClinicRef = useRef<number | null>(null);
  useEffect(() => {
    activeClinicRef.current = currentUser.id_clinica ?? null;
  }, [currentUser.id_clinica]);
  const { activeDoctor, isDoctorMode, exitDoctorMode } = useDoctorSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlCitaId = searchParams.get('citaId');

  const [actividad, setActividad] = useState<Actividad | null>(null);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [doctores, setDoctores] = useState<any[]>([]);
  const [selectedDoctorFilter, setSelectedDoctorFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  // Vista elegida (Agenda o Calendario): se recuerda en este dispositivo.
  // Si aún no se ha elegido: Agenda en el móvil y Calendario en pantallas grandes.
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
    try { localStorage.setItem('clinicnova_citas_vista', v); } catch { /* sin almacenamiento */ }
  };
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState<any>(null);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [showGuide, setShowGuide] = useState(false);

  // Sincronizar filtro según si estamos en modo Doctor (PIN) o en subcuenta asignada
  useEffect(() => {
    if (isDoctorMode && activeDoctor) {
      setSelectedDoctorFilter(String(activeDoctor.id_trabajador));
    } else if (currentUser.isDoctor && !currentUser.isAdmin && currentUser.id_trabajador) {
      setSelectedDoctorFilter(String(currentUser.id_trabajador));
    } else {
      // Director General: puede ver todos los doctores
      setSelectedDoctorFilter('all');
    }
  }, [isDoctorMode, activeDoctor, currentUser.isDoctor, currentUser.isAdmin, currentUser.id_trabajador]);

  // Apertura directa de cita por ID (desde campanita de notificaciones o deep link)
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
      // Si el estado de la cita abierta difiere del filtro activo, quitar el filtro para que el usuario también la vea en agenda
      if (filterStatus !== 'all' && (found.estado || '').toLowerCase() !== filterStatus.toLowerCase()) {
        setFilterStatus('all');
      }
      setSelectedAppointment(found);
      setIsModalOpen(true);
    }
  };

  // 1. Efecto para escuchar apertura de cita desde URL param (?citaId=123)
  useEffect(() => {
    if (urlCitaId) {
      openAppointmentById(urlCitaId);
    }
  }, [urlCitaId, appointments.length]);

  // 2. Efecto para escuchar evento personalizado 'open-appointment-detail' (desde campanita en la misma pestaña)
  useEffect(() => {
    const handleDetailEvent = (e: any) => {
      if (e.detail?.citaId) {
        openAppointmentById(e.detail.citaId);
      }
    };
    window.addEventListener('open-appointment-detail', handleDetailEvent);
    return () => window.removeEventListener('open-appointment-detail', handleDetailEvent);
  }, [appointments]);

  useEffect(() => {
    if (!currentUser.id_clinica) return;
    // 1. Carga inicial con spinner de pantalla
    loadAppointments(true);

    // 2. Suscripción en tiempo real con Supabase Realtime (WebSockets), solo de esta clínica
    const channel = supabase
      .channel(`realtime_admin_citas_${currentUser.id_clinica}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'citas_generadas_v2', filter: `id_clinica=eq.${currentUser.id_clinica}` },
        (payload) => {
          console.log('[Dashboard Realtime] Cambio en citas_generadas_v2 detectado:', payload);
          loadAppointments(false);
        }
      )
      .subscribe();

    // 3. Polling de respaldo automático cada 10 segundos
    const pollInterval = setInterval(() => {
      loadAppointments(false);
    }, 10000);

    // 4. Refresco automático instantáneo al regresar a la pestaña del navegador
    const handleFocus = () => loadAppointments(false);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadAppointments(false);
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(pollInterval);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [currentUser.id_clinica]);

  const loadAppointments = async (showFullLoading = false) => {
    try {
      if (showFullLoading) {
        setLoading(true);
      }
      const clinicId = currentUser.id_clinica;
      if (!clinicId) return;
      const res = await apiFetch(`/api/citas/manage?clinicId=${clinicId}`);
      const data = await res.json();
      if (clinicId !== activeClinicRef.current) return;

      if (data.success && Array.isArray(data.doctores)) {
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

      setActividad(data.adelantos || null);
      const citas = data.success ? data.citas : [];
      const normalizeStatus = (raw?: string, fin?: string) => {
        if (!raw) return 'Pendiente';
        const s = raw.trim().toLowerCase();
        if (s === 'cancelada' || s === 'cancelled') return 'Cancelada';
        if (s === 'no show' || s === 'no_show') return 'No Show';

        // Si ya está marcada como completada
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
          // Sin servicios externos de avatares: no se envían nombres de pacientes a terceros
          pacienteFoto: '',
          fecha: fechaStr,
          hora: hora,
          tipo: cita.motivo || 'Consulta General',
          estado: normalizeStatus(cita.estado, cita.fecha_fin),
          notas: cita.notas || '',
          duracion: duracionReal(cita) || cita.duracion || 30,
          telefono: cita.telefono || ''
        };
      });

      setAppointments(formattedAppointments);
    } catch (error) {
      console.error('Error al cargar citas:', error);
    } finally {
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
        message: 'Citas y estados sincronizados al instante en tiempo real.',
        type: 'info'
      });
    } catch (e) {
      console.error('Error al refrescar:', e);
    } finally {
      setTimeout(() => {
        setIsRefreshing(false);
      }, 500);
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
        })
      });

      const result = await res.json();
      if (!result.success) {
        throw new Error(result.error || 'Error al guardar en el servidor');
      }

      if (result.whatsappSent) {
        setNotificationToast({
          message: `✅ Cita guardada y WhatsApp enviado con éxito a ${appointmentData.telefono}`,
          type: 'success'
        });
      } else {
        setNotificationToast({
          message: `✅ Cita guardada correctamente${appointmentData.telefono ? ` (Tel: ${appointmentData.telefono})` : ''}`,
          type: 'success'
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
      const apt = appointments.find(a => a.id === appointmentId);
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
          estado: newStatus
        })
      });

      const result = await res.json();
      if (!result.success) {
        throw new Error(result.error || 'Error al actualizar estado en el servidor');
      }

      // Mostrar la cancelación solo después de recibir confirmación del servidor.
      setAppointments(prev =>
        prev.map(a => (a.id === appointmentId ? { ...a, estado: newStatus } : a))
      );
      setSelectedAppointment((prev: any) =>
        prev && prev.id === appointmentId ? { ...prev, estado: newStatus } : prev
      );

      if (result.whatsappSent) {
        setNotificationToast({
          message: action === 'cancel'
            ? 'Cancelación notificada. Consulta el resultado de las ofertas en Recuperación de huecos.'
            : `Estado actualizado a "${newStatus}". Notificación enviada por WhatsApp al ${apt?.telefono}.`,
          type: 'success'
        });
      } else {
        setNotificationToast({
          message: `Estado actualizado a "${newStatus}" correctamente.`,
          type: 'info'
        });
      }

      // 3. Sincronizar datos oficiales
      await loadAppointments();
    } catch (error: any) {
      console.error('Error al cambiar estado:', error);
      alert('Error al cambiar el estado: ' + (error.message || 'Error de conexión'));
      await loadAppointments();
      throw error;
    }
  };

  // Citas que cumplen el filtro de especialista y la búsqueda (sobre ellas se cuentan los estados)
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
      <div className="p-4 md:p-6 flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-sky-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">Cargando citas...</p>
        </div>
      </div>
    );
  }

  const ofertas = actividad?.filas.filter(f => selectedDoctorFilter === 'all' || String(f.profesional) === selectedDoctorFilter) || [];
  const pendientes = Array.from(new Map(ofertas.filter(f => f.revisar).map(f => [f.cita + '-' + f.destino + f.revisar, f])).values());

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-4 relative max-w-[1600px] mx-auto">
      {/* Aviso flotante (por encima de la barra inferior en móvil) */}
      {notificationToast && (
        <div
          role="status"
          className={`fixed z-50 left-4 right-4 bottom-24 lg:bottom-6 sm:left-auto sm:right-6 sm:max-w-md p-4 rounded-xl shadow-2xl flex items-start gap-3 border ${
            notificationToast.type === 'success' ? 'bg-gray-900 text-white border-gray-800' : 'bg-white text-gray-900 border-gray-200'
          }`}
        >
          <i className={`text-xl flex-shrink-0 ${notificationToast.type === 'success' ? 'ri-checkbox-circle-fill text-emerald-400' : 'ri-information-line text-sky-500'}`}></i>
          <p className="text-sm font-medium flex-1">{notificationToast.message}</p>
          <button onClick={() => setNotificationToast(null)} className="opacity-60 hover:opacity-100 cursor-pointer" aria-label="Cerrar aviso">
            <i className="ri-close-line text-lg"></i>
          </button>
        </div>
      )}

      {/* Cabecera */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-gray-900">Citas</h1>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              En vivo
            </span>
          </div>
          <p className="text-sm text-gray-500 mt-0.5 hidden sm:block">La agenda de la clínica, sincronizada al momento con las reservas por WhatsApp.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowGuide(true)}
            className="h-11 px-3 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 text-sm font-medium flex items-center gap-1.5 cursor-pointer"
            title="¿Qué significa cada estado?"
          >
            <i className="ri-question-line text-lg text-sky-600"></i>
            <span className="hidden sm:inline">Estados</span>
          </button>
          <button
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            className="h-11 w-11 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 flex items-center justify-center cursor-pointer disabled:opacity-60"
            title="Recargar citas"
            aria-label="Recargar citas"
          >
            <i className={`ri-refresh-line text-lg ${isRefreshing ? 'animate-spin text-sky-500' : ''}`}></i>
          </button>
          <button
            onClick={() => setIsImportModalOpen(true)}
            className="h-11 px-3 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 text-sm font-medium flex items-center gap-1.5 cursor-pointer"
            title="Importar agenda desde Excel, Gesden, Odontonet o iCal"
            aria-label="Importar agenda"
          >
            <i className="ri-file-upload-line text-lg text-emerald-600"></i>
            <span className="hidden lg:inline">Importar</span>
          </button>
          <button
            onClick={() => handleCreateAppointment()}
            className="h-11 px-3 sm:px-4 rounded-lg bg-sky-500 text-white hover:bg-sky-600 font-semibold text-sm flex items-center gap-1.5 cursor-pointer"
            aria-label="Nueva cita"
          >
            <i className="ri-add-line text-lg"></i>
            <span className="hidden sm:inline">Nueva cita</span>
          </button>
        </div>
      </div>

      {actividad && (
        <section className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700" aria-label="Recuperación de huecos">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <strong><i className="ri-calendar-check-line mr-2 text-teal-700" />Recuperación de huecos</strong>
            <span className={actividad.motivo ? 'text-amber-800' : 'text-teal-700'}>{actividad.motivo || 'Habilitada'}</span>
            <span className="text-xs text-slate-500 sm:ml-auto">Últimos 14 días{actividad.filas.length === 500 ? ' · últimas 500 ofertas' : ''}</span>
            <span><b>{ofertas.filter(f => f.aceptada).length}</b> adelantos confirmados</span>
            <span><b>{ofertas.filter(f => f.activa).length}</b> ofertas abiertas</span>
          </div>
          {pendientes.length > 0 && (
            <details className="mt-2 border-t border-slate-100 pt-2 text-amber-900">
              <summary className="cursor-pointer font-medium">Revisar en recepción ({pendientes.length})</summary>
              {pendientes.map(f => (
                <div key={currentUser.id_clinica + '-' + f.cita + '-' + f.destino + f.revisar} className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <button type="button" onClick={() => openAppointmentById(f.cita)}
                    className="block py-1 text-left underline underline-offset-2">Cita {f.cita} · {f.revisar}</button>
                  {f.verificable && <RevisionAdelanto origen={f.cita} destino={f.destino} informar={(message, ok) => {
                    setNotificationToast({ message, type: ok ? 'success' : 'info' });
                    void loadAppointments();
                  }} />}
                </div>
              ))}
            </details>
          )}
          {currentUser.isAdmin && !isDoctorMode && <Rentabilidad key={currentUser.id_clinica} zona={actividad.zona} />}
        </section>
      )}

      {/* Modo Doctor (sesión con PIN) */}
      {isDoctorMode && activeDoctor && (
        <div className="px-4 py-3 rounded-xl bg-purple-50 border border-purple-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <i className="ri-stethoscope-line text-purple-600 text-lg"></i>
            <p className="text-sm text-purple-900 truncate"><b>Mi agenda:</b> {activeDoctor.displayName} · solo tus citas</p>
          </div>
          <button
            onClick={() => exitDoctorMode()}
            className="px-3 py-1.5 rounded-lg bg-white hover:bg-purple-100 text-purple-900 border border-purple-300 text-xs font-bold cursor-pointer"
          >
            Salir a vista de dirección
          </button>
        </div>
      )}

      {/* Filtros: vista, búsqueda, estados y especialistas */}
      <div className="bg-white rounded-2xl border border-gray-200 p-3 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="flex p-1 bg-gray-100 rounded-xl" role="tablist" aria-label="Tipo de vista">
            {([['list', 'Agenda', 'ri-list-check'], ['calendar', 'Calendario', 'ri-calendar-line']] as const).map(([v, label, icon]) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={currentView === v}
                onClick={() => setCurrentView(v)}
                className={`flex-1 sm:flex-none px-4 h-10 rounded-lg text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  currentView === v ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800'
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
              className="w-full h-12 sm:h-full min-h-[48px] pl-10 pr-4 border border-gray-200 rounded-xl focus:ring-2 focus:ring-sky-500 focus:border-transparent text-sm"
            />
          </div>
        </div>

        {/* Estados: se desplazan en horizontal en el móvil */}
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:none]" role="group" aria-label="Filtrar por estado">
          <button
            type="button"
            onClick={() => setFilterStatus('all')}
            aria-pressed={filterStatus === 'all'}
            className={`h-9 px-3 rounded-full text-sm font-semibold whitespace-nowrap border cursor-pointer transition-colors ${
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
                className={`h-9 px-3 rounded-full text-sm font-semibold whitespace-nowrap border cursor-pointer transition-colors flex items-center gap-1.5 ${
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
            className={`h-9 px-3 rounded-full text-sm font-semibold whitespace-nowrap border cursor-pointer transition-colors flex items-center gap-1.5 ${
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

        {/* Explicación del filtro activo */}
        {(selectedEstado || filterStatus === 'noshow_risk') && (
          <div className="flex items-start gap-2 text-sm text-gray-600 bg-gray-50 rounded-xl px-3 py-2.5">
            <i className="ri-information-line text-sky-600 mt-0.5"></i>
            <p className="flex-1">
              {selectedEstado ? (
                <><b className="text-gray-900">{selectedEstado.label}:</b> {selectedEstado.descripcion}</>
              ) : (
                <><b className="text-gray-900">{AVISOS_ASISTENCIA.sinConfirmar.label}:</b> {AVISOS_ASISTENCIA.sinConfirmar.descripcion}</>
              )}
            </p>
            <button type="button" onClick={() => setFilterStatus('all')} className="text-xs font-semibold text-sky-700 hover:text-sky-900 whitespace-nowrap cursor-pointer">
              Quitar filtro
            </button>
          </div>
        )}

        {/* Especialistas (vista de dirección) */}
        {showDoctorChips && (
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:none] border-t border-gray-100 pt-3" role="group" aria-label="Filtrar por especialista">
            <button
              type="button"
              onClick={() => setSelectedDoctorFilter('all')}
              aria-pressed={selectedDoctorFilter === 'all'}
              className={`h-9 px-3 rounded-lg text-sm font-semibold whitespace-nowrap border cursor-pointer ${
                selectedDoctorFilter === 'all' ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
              }`}
            >
              Todos los especialistas
            </button>
            {doctores.map((doc) => {
              const isSelected = selectedDoctorFilter === String(doc.id_trabajador);
              return (
                <button
                  key={doc.id_trabajador}
                  type="button"
                  onClick={() => setSelectedDoctorFilter(isSelected ? 'all' : String(doc.id_trabajador))}
                  aria-pressed={isSelected}
                  className={`h-9 px-3 rounded-lg text-sm font-semibold whitespace-nowrap border cursor-pointer flex items-center gap-2 ${
                    isSelected ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: doc.palette?.hex || '#0ea5e9' }}></span>
                  {doc.displayName}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Vistas */}
      <div className="bg-white rounded-2xl border border-gray-200 p-3 sm:p-4 md:p-5">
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
          handleManualRefresh();
        }}
        doctores={doctores}
      />
    </div>
  );
}