import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useDoctorSession, DoctorProfile } from '@/context/DoctorSessionContext';
import { apiFetch } from '@/utils/api-client';
import { motivoPinDebil } from '@/utils/pin-rules';
import { obtenerPerfilClinica, TipoClinicaId } from '@/lib/especialidades-clinica';
import SpecialtySelect from '@/components/SpecialtySelect';

interface Doctor extends DoctorProfile {
  id_clinica: number;
  activo: boolean;
  telefono: string;
  email: string;
  tienePin: boolean;
  id_calendario_google?: string;
  palette?: DoctorProfile['palette'] & { hex?: string };
}

const ESPECIALIDADES = [
  'Fisioterapia Avanzada',
  'Médico Rehabilitador',
  'Podología',
  'Nutrición Clínica y Deportiva',
  'Psicología',
  'Medicina de Familia',
  'Osteopatía',
  'Traumatología',
  'Medicina Estética',
  'Dermatología',
  'Odontología General',
  'Ortodoncia e Implantes',
  'Implantología y Cirugía',
  'Endodoncia',
  'Periodoncia',
  'Odontopediatría',
  'Estética Dental',
];

function iniciales(nombre: string): string {
  const limpio = nombre.replace(/^(Dr\.?|Dra\.?|👨‍⚕️|👩‍⚕️)\s*/i, '').trim();
  const partes = limpio.split(/\s+/).filter(Boolean);
  return ((partes[0]?.[0] || 'D') + (partes[1]?.[0] || '')).toUpperCase();
}

function pinAleatorio(): string {
  for (;;) {
    const p = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
    if (!motivoPinDebil(p)) return p;
  }
}

/** Campo de PIN de 4 cifras grande y legible. */
function CampoPin({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={4}
      autoFocus={autoFocus}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))}
      placeholder="••••"
      className="w-full py-3 border-2 border-slate-200 focus:border-teal-500 rounded-2xl text-center text-3xl font-mono tracking-[0.5em] font-bold text-slate-900 focus:outline-none"
    />
  );
}

type ModalPin =
  | { tipo: 'doctor'; doctor: Doctor; paso: 'editar' | 'hecho'; pin: string }
  | { tipo: 'director'; paso: 'nuevo' | 'repetir'; pin: string; primero: string };

export default function EquipoPage() {
  const navigate = useNavigate();
  const { user } = useCurrentUser();
  const { impersonateDoctor } = useDoctorSession();
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [tipoClinica, setTipoClinica] = useState<TipoClinicaId>('fisioterapia_policlinica');
  const [updatingSpecialtyId, setUpdatingSpecialtyId] = useState<number | null>(null);
  const [directorTienePin, setDirectorTienePin] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const perfilClinica = obtenerPerfilClinica({ tipo_clinica: tipoClinica });

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<Doctor | null>(null);
  const [formData, setFormData] = useState({ nombre: '', especialidad: '', email: '', telefono: '', pin: '', id_calendario_google: '' });
  const [creadoPin, setCreadoPin] = useState<{ nombre: string; pin: string } | null>(null);

  const [modalPin, setModalPin] = useState<ModalPin | null>(null);
  const [errorPin, setErrorPin] = useState('');

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4500);
  };

  const pedirEquipo = useCallback(() => {
    Promise.all([
      apiFetch('/api/clinicas/equipo').then((r) => r.json()),
      apiFetch('/api/perfiles').then((r) => r.json()).catch(() => null),
    ])
      .then(([equipo, perfiles]) => {
        if (!equipo.success) throw new Error(equipo.error || 'No se pudo cargar el equipo');
        setDoctors(equipo.doctores || []);
        if (equipo.tipo_clinica) setTipoClinica(equipo.tipo_clinica as TipoClinicaId);
        if (perfiles?.success) setDirectorTienePin(Boolean(perfiles.director?.tienePin));
      })
      .catch((err) => showToast(err instanceof Error ? err.message : 'Error al cargar el equipo', 'error'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!user.id_clinica) return;
    pedirEquipo();
  }, [user.id_clinica, pedirEquipo]);

  const accionEquipo = async (payload: Record<string, unknown>) => {
    const res = await apiFetch('/api/clinicas/equipo', { method: 'POST', body: JSON.stringify(payload) });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'No se pudo guardar');
    return data;
  };

  // ---------------------------------------------------------------- Doctores
  const abrirCrear = () => {
    setEditingDoctor(null);
    setFormData({ nombre: '', especialidad: perfilClinica.defaultSpecialty, email: '', telefono: '', pin: pinAleatorio(), id_calendario_google: '' });
    setIsModalOpen(true);
  };

  const cambiarEspecialidadRapido = async (doc: Doctor, nextEsp: string) => {
    const clean = nextEsp.trim();
    if (!clean || clean === doc.especialidad) return;
    const prev = doc.especialidad;
    setDoctors((list) =>
      list.map((d) => (d.id_trabajador === doc.id_trabajador ? { ...d, especialidad: clean } : d))
    );
    setUpdatingSpecialtyId(doc.id_trabajador);
    try {
      await accionEquipo({ action: 'update', id_trabajador: doc.id_trabajador, especialidad: clean });
      showToast(`Especialidad de ${doc.nombre} actualizada a ${clean}`);
    } catch (err) {
      setDoctors((list) =>
        list.map((d) => (d.id_trabajador === doc.id_trabajador ? { ...d, especialidad: prev } : d))
      );
      showToast(err instanceof Error ? err.message : 'No se pudo cambiar la especialidad', 'error');
    } finally {
      setUpdatingSpecialtyId(null);
    }
  };

  const abrirEditar = (doc: Doctor) => {
    setEditingDoctor(doc);
    setFormData({
      nombre: doc.nombre,
      especialidad: doc.especialidad || ESPECIALIDADES[0],
      email: doc.email || '',
      telefono: doc.telefono || '',
      pin: '',
      id_calendario_google: doc.id_calendario_google || '',
    });
    setIsModalOpen(true);
  };

  const guardarDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.nombre.trim()) return showToast('Escribe el nombre del doctor', 'error');
    if (!editingDoctor) {
      const motivo = motivoPinDebil(formData.pin);
      if (motivo) return showToast(motivo, 'error');
    }
    try {
      setSaving(true);
      const payload: Record<string, unknown> = {
        action: editingDoctor ? 'update' : 'create',
        nombre: formData.nombre.trim(),
        especialidad: formData.especialidad.trim(),
        email: formData.email.trim() || null,
        telefono: formData.telefono.trim() || null,
        id_calendario_google: formData.id_calendario_google.trim() || null,
      };
      if (editingDoctor) payload.id_trabajador = editingDoctor.id_trabajador;
      else payload.pin = formData.pin;
      await accionEquipo(payload);
      setIsModalOpen(false);
      if (editingDoctor) showToast('Doctor actualizado');
      else setCreadoPin({ nombre: formData.nombre.trim(), pin: formData.pin });
      pedirEquipo();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al guardar', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleActivo = async (doc: Doctor) => {
    try {
      await accionEquipo({ action: 'toggle_active', id_trabajador: doc.id_trabajador });
      setDoctors((prev) => prev.map((d) => (d.id_trabajador === doc.id_trabajador ? { ...d, activo: !d.activo } : d)));
      showToast(`${doc.displayName || doc.nombre} ${doc.activo ? 'pausado en la agenda' : 'activado en la agenda'}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al cambiar el estado', 'error');
    }
  };

  const darDeBaja = async (doc: Doctor) => {
    if (!confirm(`¿Dar de baja a ${doc.displayName || doc.nombre}? Sus citas anteriores se conservan, pero ya no aparecerá para nuevas reservas.`)) return;
    try {
      await accionEquipo({ action: 'delete', id_trabajador: doc.id_trabajador });
      showToast(`${doc.displayName || doc.nombre} dado de baja`);
      pedirEquipo();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al dar de baja', 'error');
    }
  };

  const verComoDoctor = (doc: Doctor) => {
    impersonateDoctor(doc);
    navigate('/admin/citas');
  };

  // ---------------------------------------------------------------- PIN
  const guardarPinDoctor = async (doctor: Doctor, pin: string) => {
    const motivo = motivoPinDebil(pin);
    if (motivo) return setErrorPin(motivo);
    try {
      setSaving(true);
      const res = await apiFetch('/api/perfiles', {
        method: 'POST',
        body: JSON.stringify({ accion: 'cambiar_pin_doctor', id_trabajador: doctor.id_trabajador, pin }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'No se pudo cambiar el PIN');
      setModalPin({ tipo: 'doctor', doctor, paso: 'hecho', pin: data.pin || pin });
      setDoctors((prev) => prev.map((d) => (d.id_trabajador === doctor.id_trabajador ? { ...d, tienePin: true } : d)));
    } catch (err) {
      setErrorPin(err instanceof Error ? err.message : 'No se pudo cambiar el PIN');
    } finally {
      setSaving(false);
    }
  };

  const guardarPinDirector = async (pin: string) => {
    try {
      setSaving(true);
      const res = await apiFetch('/api/perfiles', { method: 'POST', body: JSON.stringify({ accion: 'configurar_pin_director', pin }) });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'No se pudo guardar el PIN');
      setModalPin(null);
      setDirectorTienePin(true);
      showToast('PIN del Director actualizado');
    } catch (err) {
      setErrorPin(err instanceof Error ? err.message : 'No se pudo guardar el PIN');
    } finally {
      setSaving(false);
    }
  };

  const enviarModalPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalPin) return;
    setErrorPin('');
    if (modalPin.tipo === 'doctor' && modalPin.paso === 'editar') {
      guardarPinDoctor(modalPin.doctor, modalPin.pin);
    } else if (modalPin.tipo === 'director') {
      if (modalPin.paso === 'nuevo') {
        const motivo = motivoPinDebil(modalPin.pin);
        if (motivo) return setErrorPin(motivo);
        setModalPin({ ...modalPin, paso: 'repetir', primero: modalPin.pin, pin: '' });
      } else if (modalPin.pin !== modalPin.primero) {
        setErrorPin('No coinciden. Vuelve a elegirlo.');
        setModalPin({ tipo: 'director', paso: 'nuevo', pin: '', primero: '' });
      } else {
        guardarPinDirector(modalPin.pin);
      }
    }
  };

  const conPin = doctors.filter((d) => d.tienePin).length;
  const activos = doctors.filter((d) => d.activo).length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {toast && (
        <div className={`fixed bottom-24 lg:bottom-6 right-4 left-4 sm:left-auto z-[60] p-4 rounded-2xl shadow-xl flex items-center gap-3 text-white ${toast.type === 'success' ? 'bg-slate-900' : 'bg-rose-700'}`}>
          <i className={`${toast.type === 'success' ? 'ri-checkbox-circle-fill text-emerald-400' : 'ri-error-warning-fill'} text-xl`}></i>
          <span className="text-sm font-semibold">{toast.message}</span>
        </div>
      )}

      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Equipo &amp; PINs</h1>
          <p className="text-sm text-gray-500 mt-1 max-w-2xl">
            Cada persona entra en el terminal de la clínica con su propio PIN de 4 números. Los PIN se guardan cifrados: nadie puede verlos, solo cambiarlos.
          </p>
        </div>
        <button
          type="button"
          onClick={abrirCrear}
          className="px-5 py-3 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-bold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer whitespace-nowrap"
        >
          <i className="ri-user-add-line text-lg"></i>
          Añadir doctor
        </button>
      </div>

      {/* Director + resumen */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-1 rounded-2xl bg-slate-900 text-white p-5 flex items-center gap-4">
          <span className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-300 to-amber-500 text-slate-900 flex items-center justify-center shrink-0">
            <i className="ri-shield-star-fill text-3xl"></i>
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-bold">PIN del Director</p>
            <p className="text-xs text-slate-400 mt-0.5">
              {directorTienePin === null ? 'Comprobando…' : directorTienePin ? 'Configurado' : 'Sin crear: se entra con la contraseña de la cuenta'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => { setErrorPin(''); setModalPin({ tipo: 'director', paso: 'nuevo', pin: '', primero: '' }); }}
            className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer shrink-0"
          >
            {directorTienePin ? 'Cambiar' : 'Crear'}
          </button>
        </div>
        <div className="rounded-2xl bg-white border border-gray-200 p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Doctores activos</p>
            <p className="text-3xl font-extrabold text-gray-900 mt-1">{activos}<span className="text-base font-semibold text-gray-400"> / {doctors.length}</span></p>
          </div>
          <i className="ri-nurse-line text-3xl text-teal-600"></i>
        </div>
        <div className="rounded-2xl bg-white border border-gray-200 p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Con PIN</p>
            <p className="text-3xl font-extrabold text-gray-900 mt-1">{conPin}<span className="text-base font-semibold text-gray-400"> / {doctors.length}</span></p>
          </div>
          <i className="ri-lock-password-line text-3xl text-indigo-500"></i>
        </div>
      </div>

      {/* Doctores */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3 text-sm text-gray-500">
          <span className="w-8 h-8 border-[3px] border-teal-500/25 border-t-teal-600 rounded-full animate-spin"></span>
          Cargando equipo…
        </div>
      ) : doctors.length === 0 ? (
        <div className="text-center py-16 bg-white border-2 border-dashed border-gray-200 rounded-2xl p-8">
          <i className="ri-user-heart-line text-4xl text-teal-600"></i>
          <h3 className="mt-3 text-lg font-bold text-gray-900">Aún no hay doctores</h3>
          <p className="text-sm text-gray-500 mt-1">Añade a los especialistas de la clínica y dale a cada uno su PIN.</p>
          <button type="button" onClick={abrirCrear} className="mt-5 px-5 py-2.5 bg-teal-600 text-white rounded-xl text-sm font-bold hover:bg-teal-700 cursor-pointer">
            Añadir el primer doctor
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {doctors.map((doc) => {
            const color = doc.palette?.hex || '#0d9488';
            return (
              <div key={doc.id_trabajador} className={`bg-white border border-gray-200 rounded-2xl p-5 flex flex-col gap-4 ${doc.activo ? '' : 'opacity-60'}`}>
                <div className="flex items-start gap-3">
                  <span className="w-12 h-12 rounded-2xl text-white flex items-center justify-center text-base font-bold shrink-0" style={{ background: `linear-gradient(135deg, ${color}, ${color}cc)` }}>
                    {iniciales(doc.nombre)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base font-bold text-gray-900 truncate">{doc.displayName || doc.nombre}</h3>
                    <div className="mt-1">
                      <SpecialtySelect
                        compact
                        tipoClinica={tipoClinica}
                        value={doc.especialidad || perfilClinica.defaultSpecialty}
                        disabled={updatingSpecialtyId === doc.id_trabajador}
                        onChange={(nextEsp) => cambiarEspecialidadRapido(doc, nextEsp)}
                      />
                    </div>
                    {!doc.activo && <span className="inline-block mt-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">Pausado</span>}
                  </div>
                  <div className="flex items-center shrink-0">
                    <button type="button" onClick={() => abrirEditar(doc)} className="p-2 text-gray-400 hover:text-gray-800 hover:bg-gray-100 rounded-lg cursor-pointer" title="Editar datos">
                      <i className="ri-pencil-line text-lg"></i>
                    </button>
                    <button type="button" onClick={() => toggleActivo(doc)} className="p-2 text-gray-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg cursor-pointer" title={doc.activo ? 'Pausar en la agenda' : 'Activar en la agenda'}>
                      <i className={doc.activo ? 'ri-pause-circle-line text-lg' : 'ri-play-circle-line text-lg'}></i>
                    </button>
                    <button type="button" onClick={() => darDeBaja(doc)} className="p-2 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer" title="Dar de baja">
                      <i className="ri-delete-bin-line text-lg"></i>
                    </button>
                  </div>
                </div>

                <div className={`rounded-xl px-4 py-3 flex items-center justify-between gap-3 ${doc.tienePin ? 'bg-slate-50 border border-slate-200' : 'bg-amber-50 border border-amber-200'}`}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <i className={`text-xl ${doc.tienePin ? 'ri-lock-password-fill text-emerald-600' : 'ri-error-warning-fill text-amber-600'}`}></i>
                    <div className="min-w-0">
                      <p className={`text-sm font-bold ${doc.tienePin ? 'text-gray-900' : 'text-amber-900'}`}>{doc.tienePin ? 'PIN configurado' : 'Sin PIN'}</p>
                      <p className={`text-[11px] ${doc.tienePin ? 'text-gray-500' : 'text-amber-800'}`}>{doc.tienePin ? 'Cifrado · no se puede ver' : 'No puede entrar todavía'}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setErrorPin(''); setModalPin({ tipo: 'doctor', doctor: doc, paso: 'editar', pin: '' }); }}
                    className="px-3 py-2 bg-white border border-gray-300 hover:border-gray-400 rounded-lg text-xs font-bold text-gray-800 cursor-pointer shrink-0"
                  >
                    {doc.tienePin ? 'Cambiar PIN' : 'Crear PIN'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="text-gray-400 block">Teléfono</span>
                    <span className="font-medium text-gray-800 truncate block">{doc.telefono || '—'}</span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-gray-400 block">Email</span>
                    <span className="font-medium text-gray-800 truncate block" title={doc.email}>{doc.email || '—'}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => verComoDoctor(doc)}
                  className="mt-auto w-full py-2.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <i className="ri-eye-line"></i> Ver su agenda
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Crear / editar doctor */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center z-50 sm:p-4" onClick={() => setIsModalOpen(false)}>
          <div className="bg-white rounded-t-3xl sm:rounded-2xl max-w-lg w-full p-6 shadow-2xl max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-gray-900">{editingDoctor ? `Editar ${editingDoctor.displayName || editingDoctor.nombre}` : 'Nuevo doctor'}</h3>
              <button type="button" onClick={() => setIsModalOpen(false)} className="w-9 h-9 rounded-full bg-gray-100 text-gray-500 flex items-center justify-center cursor-pointer">
                <i className="ri-close-line text-lg"></i>
              </button>
            </div>
            <form onSubmit={guardarDoctor} className="space-y-4">
              <label className="block">
                <span className="text-xs font-semibold text-gray-700">Nombre y apellidos *</span>
                <input type="text" placeholder="Ej.: Laura Martínez" value={formData.nombre} onChange={(e) => setFormData({ ...formData, nombre: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none" required />
              </label>
              <div className="block">
                <span className="text-xs font-semibold text-gray-700 block mb-1">
                  Especialidad ({perfilClinica.shortLabel})
                </span>
                <SpecialtySelect
                  tipoClinica={tipoClinica}
                  value={formData.especialidad || perfilClinica.defaultSpecialty}
                  onChange={(nextEsp) => setFormData({ ...formData, especialidad: nextEsp })}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-semibold text-gray-700">Teléfono</span>
                  <input type="tel" placeholder="+34 600 000 000" value={formData.telefono} onChange={(e) => setFormData({ ...formData, telefono: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none" />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-gray-700">Email</span>
                  <input type="email" placeholder="doctor@clinica.es" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none" />
                </label>
              </div>
              {!editingDoctor && (
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-gray-700">PIN de acceso</span>
                    <button type="button" onClick={() => setFormData({ ...formData, pin: pinAleatorio() })} className="text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer">
                      <i className="ri-refresh-line"></i> Otro al azar
                    </button>
                  </div>
                  <CampoPin value={formData.pin} onChange={(pin) => setFormData({ ...formData, pin })} />
                  <p className="mt-2 text-[11px] text-gray-500">Apúntalo y díselo en persona: después no se podrá volver a ver, solo cambiar.</p>
                </div>
              )}
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 py-3 border border-gray-300 text-gray-700 rounded-xl text-sm font-semibold cursor-pointer">Cancelar</button>
                <button type="submit" disabled={saving} className="flex-1 py-3 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-sm font-bold disabled:opacity-60 cursor-pointer">
                  {saving ? 'Guardando…' : editingDoctor ? 'Guardar cambios' : 'Crear doctor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Doctor creado: mostrar su PIN una sola vez */}
      {creadoPin && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-7 shadow-2xl text-center">
            <i className="ri-checkbox-circle-fill text-4xl text-emerald-500"></i>
            <h3 className="mt-2 text-lg font-bold text-gray-900">{creadoPin.nombre} ya está en el equipo</h3>
            <p className="text-sm text-gray-500 mt-1">Su PIN para entrar es:</p>
            <p className="mt-4 text-5xl font-mono font-extrabold tracking-[0.3em] text-slate-900">{creadoPin.pin}</p>
            <p className="mt-4 text-xs text-gray-500">Díselo en persona. Por seguridad, no se volverá a mostrar.</p>
            <button type="button" onClick={() => setCreadoPin(null)} className="mt-6 w-full py-3 rounded-xl bg-slate-900 text-white text-sm font-bold cursor-pointer">Hecho</button>
          </div>
        </div>
      )}

      {/* Cambiar PIN (doctor o Director) */}
      {modalPin && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center z-50 sm:p-4" onClick={() => setModalPin(null)}>
          <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-sm w-full p-7 shadow-2xl text-center" onClick={(e) => e.stopPropagation()}>
            {modalPin.tipo === 'doctor' && modalPin.paso === 'hecho' ? (
              <>
                <i className="ri-lock-password-fill text-4xl text-emerald-500"></i>
                <h3 className="mt-2 text-lg font-bold text-gray-900">Nuevo PIN de {modalPin.doctor.displayName || modalPin.doctor.nombre}</h3>
                <p className="mt-4 text-5xl font-mono font-extrabold tracking-[0.3em] text-slate-900">{modalPin.pin}</p>
                <p className="mt-4 text-xs text-gray-500">Díselo en persona. Por seguridad, no se volverá a mostrar.</p>
                <button type="button" onClick={() => setModalPin(null)} className="mt-6 w-full py-3 rounded-xl bg-slate-900 text-white text-sm font-bold cursor-pointer">Hecho</button>
              </>
            ) : (
              <form onSubmit={enviarModalPin}>
                <span className={`mx-auto w-14 h-14 rounded-2xl flex items-center justify-center ${modalPin.tipo === 'director' ? 'bg-slate-900 text-amber-400' : 'bg-teal-50 text-teal-700'}`}>
                  <i className={`${modalPin.tipo === 'director' ? 'ri-shield-star-fill' : 'ri-key-2-line'} text-2xl`}></i>
                </span>
                <h3 className="mt-3 text-lg font-bold text-gray-900">
                  {modalPin.tipo === 'director'
                    ? modalPin.paso === 'nuevo' ? 'Nuevo PIN del Director' : 'Repite el PIN'
                    : `${modalPin.doctor.tienePin ? 'Cambiar' : 'Crear'} el PIN de ${modalPin.doctor.displayName || modalPin.doctor.nombre}`}
                </h3>
                <p className="text-xs text-gray-500 mt-1 mb-5">
                  {modalPin.tipo === 'director' && modalPin.paso === 'repetir' ? 'Escríbelo otra vez para confirmarlo.' : 'Que no sea fácil de adivinar: nada de 0000, 1234 ni 1212.'}
                </p>
                <CampoPin key={`${modalPin.tipo}-${modalPin.paso}`} autoFocus value={modalPin.pin} onChange={(pin) => { setErrorPin(''); setModalPin({ ...modalPin, pin } as ModalPin); }} />
                {errorPin && <p className="mt-3 text-xs font-semibold text-rose-600">{errorPin}</p>}
                {modalPin.tipo === 'doctor' && (
                  <button type="button" onClick={() => setModalPin({ ...modalPin, pin: pinAleatorio() })} className="mt-3 text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer">
                    <i className="ri-refresh-line"></i> Generar uno al azar
                  </button>
                )}
                <div className="flex gap-3 mt-6">
                  <button type="button" onClick={() => setModalPin(null)} className="flex-1 py-3 border border-gray-300 text-gray-700 rounded-xl text-sm font-semibold cursor-pointer">Cancelar</button>
                  <button type="submit" disabled={saving || modalPin.pin.length !== 4} className="flex-1 py-3 bg-slate-900 text-white rounded-xl text-sm font-bold disabled:opacity-40 cursor-pointer">
                    {saving ? 'Guardando…' : modalPin.tipo === 'director' && modalPin.paso === 'nuevo' ? 'Continuar' : 'Guardar PIN'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
