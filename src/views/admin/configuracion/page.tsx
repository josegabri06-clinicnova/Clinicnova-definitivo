import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabase';
import { useMetaWhatsAppSignup } from '../../../hooks/useMetaWhatsAppSignup';
import { launchWhatsAppSignup, WHATSAPP_DIRECT_ONBOARD_URL } from '../../../utils/whatsappEmbeddedSignup';
import { preferences as defaultPreferences } from '../../../mocks/configuracion';
import TeamManagementSection from './components/TeamManagementSection';

interface UserData {
  id_trabajador: number | null;
  nombre: string;
  email: string;
  telefono: string;
  especialidad: string;
  rol: string;
}

interface ClinicState {
  id_clinica: number;
  name: string;
  cif: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  website: string;
  maps: string;
  description: string;
  reminderHours: number;
  durationMinutes: number;
  logo: string;
}

export default function Configuracion() {
  const [activeTab, setActiveTab] = useState<'clinic' | 'team' | 'account' | 'preferences'>('clinic');
  const [clinic, setClinic] = useState<ClinicState>({
    id_clinica: 1,
    name: '',
    cif: '',
    address: '',
    city: '',
    phone: '',
    email: '',
    website: '',
    maps: '',
    description: '',
    reminderHours: 24,
    durationMinutes: 60,
    logo: '/original-icon.png',
  });

  const [user, setUser] = useState<UserData>({
    id_trabajador: null,
    nombre: '',
    email: '',
    telefono: '',
    especialidad: '',
    rol: '',
  });

  const [passwords, setPasswords] = useState({
    current: '',
    newPass: '',
    confirmPass: '',
  });

  const [prefs, setPrefs] = useState(() => {
    try {
      if (typeof window !== 'undefined') {
        const saved = localStorage.getItem('clinicnova_preferences');
        if (saved) return JSON.parse(saved);
      }
    } catch {
      // fallback
    }
    return defaultPreferences;
  });

  const [showSuccessMessage, setShowSuccessMessage] = useState(false);
  const [successMessageText, setSuccessMessageText] = useState('Cambios guardados correctamente');
  const [loading, setLoading] = useState(true);
  const [savingClinic, setSavingClinic] = useState(false);
  const [savingAccount, setSavingAccount] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const [whatsapp, setWhatsapp] = useState<{
    id_clinica: number | null;
    phone_number_id: string;
    waba_id: string;
    display_phone_number: string;
    verified_name: string;
  }>({
    id_clinica: null,
    phone_number_id: '',
    waba_id: '',
    display_phone_number: '',
    verified_name: '',
  });
  const [whatsappRelinking, setWhatsappRelinking] = useState(false);
  const [whatsappLinked, setWhatsappLinked] = useState(false);

  // Listener unificado del Meta Embedded Signup: captura el WABA ID y el Phone
  // Number ID del evento y avisa al backend de ClinicNova (Vercel) usando el
  // id_clinica de la clínica del usuario logueado.
  useMetaWhatsAppSignup({
    clinicId: whatsapp.id_clinica,
    setPhoneNumberId: (value) => setWhatsapp((prev) => ({ ...prev, phone_number_id: value })),
    setWabaId: (value) => setWhatsapp((prev) => ({ ...prev, waba_id: value })),
    onSuccess: () => {
      setWhatsappLinked(true);
      setWhatsappRelinking(false);
      setErrorMessage('');
      setSuccessMessageText('¡WhatsApp vinculado exitosamente con Meta Cloud API!');
      setShowSuccessMessage(true);
      setTimeout(() => setShowSuccessMessage(false), 4000);
    },
  });

  // Cargar datos reales de la clínica desde la API / Supabase
  useEffect(() => {
    const fetchClinicAndWhatsApp = async () => {
      try {
        setLoading(true);
        const {
          data: { session },
        } = await supabase.auth.getSession();

        let clinicId = 1;

        if (session?.user) {
          const { data: link } = await supabase
            .from('usuarios_clinica')
            .select('id_clinica')
            .eq('user_id', session.user.id)
            .maybeSingle();

          if (link?.id_clinica) {
            clinicId = link.id_clinica;
          }
        }

        // Consultar el endpoint de configuración de la clínica
        const res = await fetch(`/api/clinicas/settings?clinicId=${clinicId}`);
        const data = await res.json();

        if (data.success && data.clinica) {
          const c = data.clinica;
          setClinic({
            id_clinica: c.id_clinica || clinicId,
            name: c.nombre_clinica || '',
            cif: c.nif || '',
            address: c.direccion || '',
            city: c.ciudad || '',
            phone: c.telefono || '',
            email: c.email || '',
            website: '',
            maps: c.maps || '',
            description: c.descripcion || '',
            reminderHours: Number(c.horas_recordatorio) || 24,
            durationMinutes: Number(c.duracion_cita_minutos) || 60,
            logo: '/original-icon.png',
          });

          setWhatsapp({
            id_clinica: c.id_clinica || clinicId,
            phone_number_id: c.phone_number_id || '',
            waba_id: c.waba_id || '',
            display_phone_number: c.whatsapp_display_phone_number || c.telefono || '',
            verified_name: c.whatsapp_verified_name || '',
          });
        }
      } catch (err) {
        console.error('Error al cargar la configuración de la clínica:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchClinicAndWhatsApp();
  }, []);

  const handleWhatsAppRelink = async () => {
    if (!whatsapp.id_clinica) {
      setErrorMessage('No se encontró una clínica asociada a tu cuenta');
      return;
    }
    setErrorMessage('');
    setWhatsappRelinking(true);
    try {
      const result = await launchWhatsAppSignup(whatsapp.id_clinica);
      if (!result.wabaId && !result.code) {
        setWhatsappLinked(false);
        setErrorMessage(
          'Meta cerró el flujo sin devolver datos (ni authorization code ni WABA). Revisa que el config_id tenga la Coexistencia activada.',
        );
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'WhatsAppSignupCancelledError') return;
      setErrorMessage(
        err instanceof Error ? err.message : 'No se pudo vincular WhatsApp con Meta.',
      );
    } finally {
      setWhatsappRelinking(false);
    }
  };

  // Cargar datos del usuario logueado
  useEffect(() => {
    const fetchUserData = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        
        if (!session?.user?.email) {
          return;
        }

        const authEmail = session.user.email;

        const { data: trabajador, error } = await supabase
          .from('trabajadores_v2')
          .select('id_trabajador, nombre, email, telefono, especialidad, rol')
          .eq('email', authEmail)
          .maybeSingle();

        if (error) {
          console.error('Error fetching user data:', error);
        }

        if (trabajador) {
          setUser({
            id_trabajador: trabajador.id_trabajador,
            nombre: trabajador.nombre || '',
            email: trabajador.email || authEmail,
            telefono: trabajador.telefono || '',
            especialidad: trabajador.especialidad || '',
            rol: trabajador.rol || 'Administrador',
          });
        } else {
          setUser({
            id_trabajador: null,
            nombre: session.user.user_metadata?.full_name || session.user.user_metadata?.name || authEmail.split('@')[0],
            email: authEmail,
            telefono: '',
            especialidad: '',
            rol: 'Administrador',
          });
        }
      } catch (err) {
        console.error('Unexpected error loading user profile:', err);
      }
    };

    fetchUserData();
  }, []);

  // Guardar datos de la clínica de forma real en la base de datos
  const handleSaveClinic = async () => {
    setSavingClinic(true);
    setErrorMessage('');
    setShowSuccessMessage(false);

    try {
      const res = await fetch('/api/clinicas/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_clinica: clinic.id_clinica || 1,
          nombre_clinica: clinic.name,
          nif: clinic.cif,
          direccion: clinic.address,
          ciudad: clinic.city,
          telefono: clinic.phone,
          email: clinic.email,
          descripcion: clinic.description,
          maps: clinic.maps,
          duracion_cita_minutos: Number(clinic.durationMinutes) || 60,
          horas_recordatorio: Number(clinic.reminderHours) || 24,
        }),
      });

      const json = await res.json();
      if (!json.success) {
        throw new Error(json.error || 'Error al guardar los datos de la clínica');
      }

      setSuccessMessageText('✓ Datos de la clínica actualizados correctamente');
      setShowSuccessMessage(true);
      setTimeout(() => setShowSuccessMessage(false), 3500);
    } catch (err: any) {
      console.error('Error al guardar datos de la clínica:', err);
      setErrorMessage(err.message || 'Error inesperado al guardar los cambios');
    } finally {
      setSavingClinic(false);
    }
  };

  // Guardar datos personales de la cuenta y actualizar contraseña si se especificó
  const handleSaveAccount = async () => {
    setSavingAccount(true);
    setErrorMessage('');
    setShowSuccessMessage(false);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      
      if (!session?.user?.email) {
        setErrorMessage('No hay sesión activa');
        setSavingAccount(false);
        return;
      }

      const authEmail = session.user.email;

      // 1. Guardar o actualizar trabajador
      if (user.id_trabajador) {
        const { error } = await supabase
          .from('trabajadores_v2')
          .update({
            nombre: user.nombre.trim(),
            telefono: user.telefono.trim(),
            especialidad: user.especialidad.trim(),
            updated_at: new Date().toISOString(),
          })
          .eq('id_trabajador', user.id_trabajador);

        if (error) {
          console.error('Error updating worker:', error);
          setErrorMessage('Error al guardar los cambios del perfil');
          setSavingAccount(false);
          return;
        }
      } else {
        const { data: clinicaData } = await supabase
          .from('usuarios_clinica')
          .select('id_clinica')
          .eq('user_id', session.user.id)
          .maybeSingle();

        const clinicIdToAssign = clinicaData?.id_clinica || clinic.id_clinica || 1;

        const { data: newUser, error } = await supabase
          .from('trabajadores_v2')
          .insert({
            nombre: user.nombre.trim(),
            email: authEmail,
            telefono: user.telefono.trim() || '',
            especialidad: user.especialidad.trim(),
            rol: 'Administrador',
            activo: true,
            id_clinica: clinicIdToAssign,
          })
          .select('id_trabajador')
          .maybeSingle();

        if (error) {
          console.error('Error creating worker:', error);
          setErrorMessage('Error al registrar el perfil');
          setSavingAccount(false);
          return;
        }

        if (newUser) {
          setUser((prev) => ({ ...prev, id_trabajador: newUser.id_trabajador }));
        }
      }

      // 2. Si introdujo nueva contraseña, actualizarla en Supabase Auth
      if (passwords.newPass) {
        if (passwords.newPass !== passwords.confirmPass) {
          setErrorMessage('La nueva contraseña y la confirmación no coinciden');
          setSavingAccount(false);
          return;
        }

        if (passwords.newPass.length < 6) {
          setErrorMessage('La nueva contraseña debe tener al menos 6 caracteres');
          setSavingAccount(false);
          return;
        }

        const { error: pwdError } = await supabase.auth.updateUser({
          password: passwords.newPass,
        });

        if (pwdError) {
          setErrorMessage(`Error al cambiar contraseña: ${pwdError.message}`);
          setSavingAccount(false);
          return;
        }

        setPasswords({ current: '', newPass: '', confirmPass: '' });
      }

      setSuccessMessageText('✓ Perfil de usuario y seguridad guardados con éxito');
      setShowSuccessMessage(true);
      setTimeout(() => setShowSuccessMessage(false), 3500);
    } catch (err: any) {
      console.error('Unexpected error saving account:', err);
      setErrorMessage(err.message || 'Error inesperado al guardar');
    } finally {
      setSavingAccount(false);
    }
  };

  // Guardar preferencias en localStorage
  const handleSavePreferences = () => {
    try {
      localStorage.setItem('clinicnova_preferences', JSON.stringify(prefs));
      setSuccessMessageText('✓ Preferencias guardadas correctamente');
      setShowSuccessMessage(true);
      setTimeout(() => setShowSuccessMessage(false), 3000);
    } catch (err) {
      console.error('Error saving preferences:', err);
      setErrorMessage('No se pudieron guardar las preferencias localmente');
    }
  };

  const getRolDisplay = (rol: string) => {
    const roles: Record<string, string> = {
      admin: 'Administrador',
      owner: 'Propietario',
      doctor: 'Doctor',
      dentista: 'Doctor Odontólogo',
      recepcionista: 'Recepcionista',
      Administrador: 'Administrador',
    };
    return roles[rol] || rol || 'Administrador';
  };

  return (
    <div className="max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Configuración</h1>
        <p className="text-gray-600 mt-1">Gestiona los datos de tu clínica, perfil de acceso y preferencias del sistema</p>
      </div>

      {/* Success Message Banner */}
      {showSuccessMessage && (
        <div className="mb-6 bg-teal-50 border border-teal-200 text-teal-800 px-4 py-3.5 rounded-xl flex items-center gap-3 shadow-xs animate-in fade-in">
          <i className="ri-checkbox-circle-fill text-xl text-teal-600"></i>
          <span className="font-medium text-sm">{successMessageText}</span>
          <button onClick={() => setShowSuccessMessage(false)} className="ml-auto text-teal-700 hover:text-teal-900 cursor-pointer">
            <i className="ri-close-line text-lg"></i>
          </button>
        </div>
      )}

      {/* Error Message Banner */}
      {errorMessage && (
        <div className="mb-6 bg-red-50 border border-red-200 text-red-800 px-4 py-3.5 rounded-xl flex items-center gap-3 shadow-xs">
          <i className="ri-error-warning-fill text-xl text-red-600"></i>
          <span className="font-medium text-sm">{errorMessage}</span>
          <button onClick={() => setErrorMessage('')} className="ml-auto text-red-700 hover:text-red-900 cursor-pointer">
            <i className="ri-close-line text-lg"></i>
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 mb-6 overflow-hidden">
        <div className="border-b border-gray-200 bg-gray-50/60">
          <div className="flex gap-2 p-2">
            <button
              onClick={() => setActiveTab('clinic')}
              className={`flex-1 px-4 py-3 text-sm font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-2 ${
                activeTab === 'clinic'
                  ? 'bg-white text-teal-700 shadow-xs border border-gray-200/80'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100/60'
              }`}
            >
              <i className="ri-hospital-line text-base"></i>
              Datos de la Clínica
            </button>
            <button
              onClick={() => setActiveTab('team')}
              className={`flex-1 px-4 py-3 text-sm font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-2 ${
                activeTab === 'team'
                  ? 'bg-white text-teal-700 shadow-xs border border-gray-200/80'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100/60'
              }`}
            >
              <i className="ri-team-line text-base"></i>
              Equipo & Doctores
            </button>
            <button
              onClick={() => setActiveTab('account')}
              className={`flex-1 px-4 py-3 text-sm font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-2 ${
                activeTab === 'account'
                  ? 'bg-white text-teal-700 shadow-xs border border-gray-200/80'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100/60'
              }`}
            >
              <i className="ri-user-line text-base"></i>
              Mi Cuenta
            </button>
            <button
              onClick={() => setActiveTab('preferences')}
              className={`flex-1 px-4 py-3 text-sm font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-2 ${
                activeTab === 'preferences'
                  ? 'bg-white text-teal-700 shadow-xs border border-gray-200/80'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100/60'
              }`}
            >
              <i className="ri-settings-3-line text-base"></i>
              Preferencias
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-8">
          {/* TAB 1: DATOS DE LA CLÍNICA */}
          {activeTab === 'clinic' && (
            <div className="space-y-6">
              {loading ? (
                <div className="flex flex-col items-center justify-center py-16 gap-3">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
                  <span className="text-sm text-gray-600 font-medium">Cargando datos de la clínica...</span>
                </div>
              ) : (
                <>
                  <div>
                    <h3 className="text-lg font-bold text-gray-900 mb-1">Información de la Clínica</h3>
                    <p className="text-xs text-gray-500 mb-5">
                      Estos datos se muestran a los pacientes y se utilizan en los mensajes oficiales de WhatsApp y Google Maps.
                    </p>

                    {/* Logo */}
                    <div className="mb-6 p-4 rounded-xl border border-gray-100 bg-gray-50/50 flex flex-wrap items-center gap-5">
                      <div className="w-20 h-20 rounded-xl border-2 border-gray-200 overflow-hidden bg-white flex items-center justify-center shadow-xs">
                        <img src={clinic.logo} alt="Logo de la clínica" className="w-full h-full object-contain p-1" />
                      </div>
                      <div className="flex-1 min-w-[200px]">
                        <p className="text-sm font-semibold text-gray-900">Logomarca de la Clínica</p>
                        <p className="text-xs text-gray-500 mt-0.5">PNG, JPG o SVG. Se muestra en el panel de citas y documentos.</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      {/* Nombre de la Clínica */}
                      <div>
                        <label className="block text-sm font-semibold text-gray-900 mb-2">
                          Nombre de la Clínica <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={clinic.name}
                          onChange={(e) => setClinic({ ...clinic, name: e.target.value })}
                          className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-sm bg-white text-gray-900 placeholder:text-gray-400 font-medium transition-colors shadow-2xs"
                          placeholder="Ej: Clínica Dental Central"
                        />
                      </div>

                      {/* CIF/NIF */}
                      <div>
                        <label className="block text-sm font-semibold text-gray-900 mb-2">CIF / NIF</label>
                        <input
                          type="text"
                          value={clinic.cif}
                          onChange={(e) => setClinic({ ...clinic, cif: e.target.value })}
                          className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-sm bg-white text-gray-900 placeholder:text-gray-400 font-medium transition-colors shadow-2xs uppercase"
                          placeholder="Ej: B12345678"
                        />
                      </div>

                      {/* Dirección */}
                      <div className="md:col-span-2">
                        <label className="block text-sm font-semibold text-gray-900 mb-2">Dirección Física</label>
                        <input
                          type="text"
                          value={clinic.address}
                          onChange={(e) => setClinic({ ...clinic, address: e.target.value })}
                          className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-sm bg-white text-gray-900 placeholder:text-gray-400 font-medium transition-colors shadow-2xs"
                          placeholder="Ej: Gran Vía, 28, Planta 1, 28013 Madrid"
                        />
                      </div>

                      {/* Teléfono */}
                      <div>
                        <label className="block text-sm font-semibold text-gray-900 mb-2">
                          Teléfono de Contacto <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="tel"
                          value={clinic.phone}
                          onChange={(e) => setClinic({ ...clinic, phone: e.target.value })}
                          className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-sm bg-white text-gray-900 placeholder:text-gray-400 font-medium transition-colors shadow-2xs"
                          placeholder="Ej: 34618298911"
                        />
                      </div>

                      {/* Email */}
                      <div>
                        <label className="block text-sm font-semibold text-gray-900 mb-2">Email de Contacto</label>
                        <input
                          type="email"
                          value={clinic.email}
                          onChange={(e) => setClinic({ ...clinic, email: e.target.value })}
                          className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-sm bg-white text-gray-900 placeholder:text-gray-400 font-medium transition-colors shadow-2xs"
                          placeholder="contacto@tuclinica.com"
                        />
                      </div>

                      {/* Google Maps / Reviews Link */}
                      <div className="md:col-span-2">
                        <div className="flex items-center justify-between mb-2">
                          <label className="block text-sm font-semibold text-gray-900">
                            ⭐ Enlace de Google Maps / Reseñas (Google Business Profile)
                          </label>
                          <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                            Booster de Reseñas Automático
                          </span>
                        </div>
                        <input
                          type="url"
                          value={clinic.maps}
                          onChange={(e) => setClinic({ ...clinic, maps: e.target.value })}
                          className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-sm bg-white text-gray-900 placeholder:text-gray-400 font-medium transition-colors shadow-2xs"
                          placeholder="https://maps.app.goo.gl/..."
                        />
                        <p className="text-xs text-gray-500 mt-1">
                          Este link se envía automáticamente 2 horas después de la cita del paciente para captar reseñas positivas de 5 estrellas en Google.
                        </p>
                      </div>

                      {/* Duración de cita & horas de recordatorio */}
                      <div>
                        <label className="block text-sm font-semibold text-gray-900 mb-2">Duración por Cita (Minutos)</label>
                        <input
                          type="number"
                          value={clinic.durationMinutes}
                          onChange={(e) => setClinic({ ...clinic, durationMinutes: Number(e.target.value) || 30 })}
                          min={15}
                          max={240}
                          step={15}
                          className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-sm bg-white text-gray-900 placeholder:text-gray-400 font-medium transition-colors shadow-2xs"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-semibold text-gray-900 mb-2">Antelación Recordatorios (Horas)</label>
                        <select
                          value={clinic.reminderHours}
                          onChange={(e) => setClinic({ ...clinic, reminderHours: Number(e.target.value) })}
                          className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-sm bg-white text-gray-900 font-medium transition-colors shadow-2xs"
                        >
                          <option value={12}>12 horas antes</option>
                          <option value={24}>24 horas antes (Recomendado)</option>
                          <option value={48}>48 horas antes (Doble confirmación)</option>
                        </select>
                      </div>

                      {/* Descripción */}
                      <div className="md:col-span-2">
                        <label className="block text-sm font-semibold text-gray-900 mb-2">Descripción de la Clínica</label>
                        <textarea
                          value={clinic.description}
                          onChange={(e) => setClinic({ ...clinic, description: e.target.value })}
                          rows={3}
                          className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-sm bg-white text-gray-900 placeholder:text-gray-400 font-medium resize-none transition-colors shadow-2xs"
                          placeholder="Descripción breve de la especialidad y servicios de la clínica..."
                        />
                      </div>
                    </div>
                  </div>

                  {/* Conexión de WhatsApp Business */}
                  <div className="rounded-xl border-2 border-emerald-200 bg-emerald-50/40 p-5 mt-6">
                    <div className="flex items-center gap-2 mb-1">
                      <i className="ri-whatsapp-fill text-emerald-600 text-xl"></i>
                      <h3 className="text-base font-bold text-gray-900">
                        Conexión de WhatsApp Business con Meta Cloud API
                      </h3>
                    </div>
                    <p className="text-xs text-gray-600 mb-4">
                      Gestiona la conexión del número oficial de WhatsApp de tu clínica vinculado con Meta Business Manager.
                    </p>

                    <div className="flex flex-wrap items-center gap-2 mb-4">
                      {whatsapp.phone_number_id ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                          <i className="ri-checkbox-circle-fill text-sm"></i>
                          WhatsApp Cloud API: Conectado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-300">
                          <i className="ri-close-circle-fill text-sm"></i>
                          WhatsApp No Vinculado
                        </span>
                      )}
                      {whatsappLinked && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-emerald-600 text-white">
                          <i className="ri-check-double-line"></i>
                          Vinculado con éxito
                        </span>
                      )}
                    </div>

                    {(whatsapp.display_phone_number || whatsapp.waba_id || whatsapp.phone_number_id) && (
                      <div className="mb-4 rounded-lg border border-emerald-200 bg-white p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="text-gray-500 font-medium">Número de WhatsApp</span>
                          <span className="font-mono font-semibold text-gray-900 text-right">{whatsapp.display_phone_number || '—'}</span>
                        </div>
                        {whatsapp.verified_name && (
                          <div className="flex items-center justify-between gap-3 text-xs">
                            <span className="text-gray-500 font-medium">Nombre verificado</span>
                            <span className="text-gray-900 font-semibold text-right">{whatsapp.verified_name}</span>
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="text-gray-500 font-medium">WABA ID</span>
                          <span className="font-mono text-gray-900 text-right break-all">{whatsapp.waba_id || '—'}</span>
                        </div>
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="text-gray-500 font-medium">Phone Number ID</span>
                          <span className="font-mono text-gray-900 text-right break-all">{whatsapp.phone_number_id || '—'}</span>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={handleWhatsAppRelink}
                        disabled={whatsappRelinking || !whatsapp.id_clinica}
                        className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-white text-sm font-semibold transition-all disabled:opacity-60 whitespace-nowrap cursor-pointer shadow-xs ${
                          whatsappLinked ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-[#25D366] hover:bg-[#1DA851]'
                        }`}
                      >
                        {whatsappRelinking ? (
                          <>
                            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                            Abriendo Meta...
                          </>
                        ) : whatsappLinked ? (
                          <>
                            <i className="ri-checkbox-circle-fill text-lg"></i>
                            ✓ Meta Conectado
                          </>
                        ) : (
                          <>
                            <i className="ri-whatsapp-fill text-lg"></i>
                            Vincular / Re-vincular WhatsApp
                          </>
                        )}
                      </button>

                      <a
                        href={WHATSAPP_DIRECT_ONBOARD_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:text-emerald-950 hover:underline cursor-pointer"
                      >
                        <i className="ri-external-link-line"></i>
                        Onboarding directo en Meta
                      </a>
                    </div>
                  </div>

                  {/* Botón Guardar Cambios */}
                  <div className="flex justify-end pt-4 border-t border-gray-200">
                    <button
                      onClick={handleSaveClinic}
                      disabled={savingClinic}
                      className="px-6 py-2.5 bg-teal-600 text-white font-semibold rounded-lg hover:bg-teal-700 transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer flex items-center gap-2 shadow-xs"
                    >
                      {savingClinic ? (
                        <>
                          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                          Guardando en base de datos...
                        </>
                      ) : (
                        <>
                          <i className="ri-save-line text-lg"></i>
                          Guardar Datos de la Clínica
                        </>
                      )}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 2: EQUIPO Y DOCTORES */}
          {activeTab === 'team' && (
            <TeamManagementSection clinicId={clinic.id_clinica || 1} />
          )}

          {/* TAB 3: MI CUENTA */}
          {activeTab === 'account' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-lg font-bold text-gray-900 mb-1">Información Personal</h3>
                <p className="text-xs text-gray-500 mb-5">
                  Tus datos de acceso y perfil como facultativo o administrador en ClinicNova.
                </p>

                {/* Avatar */}
                <div className="mb-6 flex items-center gap-4 p-4 rounded-xl border border-gray-100 bg-gray-50/50">
                  <div className="w-16 h-16 rounded-full border-2 border-teal-200 bg-teal-100 flex items-center justify-center shadow-xs">
                    <span className="text-2xl font-bold text-teal-700">
                      {user.nombre ? user.nombre.charAt(0).toUpperCase() : 'U'}
                    </span>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-gray-900">{user.nombre || 'Usuario'}</p>
                    <p className="text-xs text-gray-500">{user.email}</p>
                    <span className="inline-block mt-1 text-[11px] font-semibold bg-teal-100 text-teal-800 px-2 py-0.5 rounded">
                      {getRolDisplay(user.rol)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Nombre Completo</label>
                    <input
                      type="text"
                      value={user.nombre}
                      onChange={(e) => setUser({ ...user, nombre: e.target.value })}
                      className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-sm bg-white text-gray-900 placeholder:text-gray-400 font-medium transition-colors shadow-2xs"
                      placeholder="Tu nombre y apellidos"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Rol en el Sistema</label>
                    <input
                      type="text"
                      value={getRolDisplay(user.rol)}
                      disabled
                      className="w-full px-4 py-2.5 border border-gray-300 rounded-lg bg-gray-50 text-gray-600 text-sm font-medium cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Email de Acceso</label>
                    <input
                      type="email"
                      value={user.email}
                      disabled
                      className="w-full px-4 py-2.5 border border-gray-300 rounded-lg bg-gray-50 text-gray-600 text-sm font-medium cursor-not-allowed"
                    />
                    <p className="text-[11px] text-gray-500 mt-1">El email está vinculado a tu autenticación segura de Supabase.</p>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Teléfono Personal</label>
                    <input
                      type="tel"
                      value={user.telefono}
                      onChange={(e) => setUser({ ...user, telefono: e.target.value })}
                      className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-sm bg-white text-gray-900 placeholder:text-gray-400 font-medium transition-colors shadow-2xs"
                      placeholder="+34 600 000 000"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Especialidad Médica / Puesto</label>
                    <input
                      type="text"
                      value={user.especialidad}
                      onChange={(e) => setUser({ ...user, especialidad: e.target.value })}
                      className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-sm bg-white text-gray-900 placeholder:text-gray-400 font-medium transition-colors shadow-2xs"
                      placeholder="Ej: Odontología General, Ortodoncia, Dirección Médica..."
                    />
                  </div>
                </div>
              </div>

              {/* Seguridad / Cambio de Contraseña */}
              <div className="pt-6 border-t border-gray-200">
                <h3 className="text-base font-bold text-gray-900 mb-1">Seguridad & Contraseña</h3>
                <p className="text-xs text-gray-500 mb-4">
                  Actualiza tu contraseña de acceso si deseas renovar tus credenciales.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Nueva Contraseña</label>
                    <input
                      type="password"
                      value={passwords.newPass}
                      onChange={(e) => setPasswords({ ...passwords, newPass: e.target.value })}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-sm bg-white text-gray-900 placeholder:text-gray-400 font-medium transition-colors shadow-2xs"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Confirmar Nueva Contraseña</label>
                    <input
                      type="password"
                      value={passwords.confirmPass}
                      onChange={(e) => setPasswords({ ...passwords, confirmPass: e.target.value })}
                      placeholder="Repite la contraseña"
                      className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-sm bg-white text-gray-900 placeholder:text-gray-400 font-medium transition-colors shadow-2xs"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-4 border-t border-gray-200">
                <button
                  onClick={handleSaveAccount}
                  disabled={savingAccount}
                  className="px-6 py-2.5 bg-teal-600 text-white font-semibold rounded-lg hover:bg-teal-700 transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer flex items-center gap-2 shadow-xs"
                >
                  {savingAccount ? (
                    <>
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                      Guardando perfil...
                    </>
                  ) : (
                    <>
                      <i className="ri-save-line text-lg"></i>
                      Guardar Cambios de Cuenta
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: PREFERENCIAS */}
          {activeTab === 'preferences' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-lg font-bold text-gray-900 mb-1">Preferencias del Sistema</h3>
                <p className="text-xs text-gray-500 mb-5">
                  Configura el formato de hora, idioma y alertas en tu sesión.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-6">
                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Idioma</label>
                    <select
                      value={prefs.language}
                      onChange={(e) => setPrefs({ ...prefs, language: e.target.value })}
                      className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-sm bg-white text-gray-900 font-medium transition-colors shadow-2xs"
                    >
                      <option value="es">Español (España)</option>
                      <option value="en">English (UK)</option>
                      <option value="ca">Català</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Zona Horaria Oficial</label>
                    <select
                      value={prefs.timezone}
                      onChange={(e) => setPrefs({ ...prefs, timezone: e.target.value })}
                      className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-sm bg-white text-gray-900 font-medium transition-colors shadow-2xs"
                    >
                      <option value="Europe/Madrid">Madrid / Península (CET/CEST - GMT+1)</option>
                      <option value="Atlantic/Canary">Canarias (WET/WEST - GMT+0)</option>
                      <option value="Europe/London">Londres (GMT+0)</option>
                      <option value="America/Bogota">Bogotá / Lima (GMT-5)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Formato de Fecha</label>
                    <select
                      value={prefs.dateFormat}
                      onChange={(e) => setPrefs({ ...prefs, dateFormat: e.target.value })}
                      className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-sm bg-white text-gray-900 font-medium transition-colors shadow-2xs"
                    >
                      <option value="DD/MM/YYYY">DD/MM/YYYY (Ej: 14/10/2026)</option>
                      <option value="YYYY-MM-DD">YYYY-MM-DD (ISO)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Formato de Hora</label>
                    <select
                      value={prefs.timeFormat}
                      onChange={(e) => setPrefs({ ...prefs, timeFormat: e.target.value })}
                      className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-sm bg-white text-gray-900 font-medium transition-colors shadow-2xs"
                    >
                      <option value="24h">24 horas (Ej: 14:30)</option>
                      <option value="12h">12 horas (AM / PM)</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="pt-6 border-t border-gray-200">
                <h3 className="text-base font-bold text-gray-900 mb-1">Notificaciones en Plataforma</h3>
                <p className="text-xs text-gray-500 mb-4">
                  Activa o desactiva qué eventos disparan alertas en tu campana de notificaciones.
                </p>

                <div className="space-y-3">
                  <div className="flex items-center justify-between p-3.5 bg-gray-50/50 rounded-xl border border-gray-200/60">
                    <div>
                      <p className="text-sm font-semibold text-gray-900">Recordatorios de Citas Automáticos</p>
                      <p className="text-xs text-gray-500">Notificar confirmaciones y cancelaciones recibidas por WhatsApp</p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={prefs.notifications?.appointmentReminders ?? true}
                        onChange={(e) =>
                          setPrefs({
                            ...prefs,
                            notifications: { ...prefs.notifications, appointmentReminders: e.target.checked },
                          })
                        }
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-teal-600"></div>
                    </label>
                  </div>

                  <div className="flex items-center justify-between p-3.5 bg-gray-50/50 rounded-xl border border-gray-200/60">
                    <div>
                      <p className="text-sm font-semibold text-gray-900">Alertas de Pacientes & Facturas</p>
                      <p className="text-xs text-gray-500">Avisos de facturas emitidas y pendientes</p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={prefs.notifications?.invoiceAlerts ?? true}
                        onChange={(e) =>
                          setPrefs({
                            ...prefs,
                            notifications: { ...prefs.notifications, invoiceAlerts: e.target.checked },
                          })
                        }
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-teal-600"></div>
                    </label>
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-4 border-t border-gray-200">
                <button
                  onClick={handleSavePreferences}
                  className="px-6 py-2.5 bg-teal-600 text-white font-semibold rounded-lg hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer flex items-center gap-2 shadow-xs"
                >
                  <i className="ri-save-line text-lg"></i>
                  Guardar Preferencias
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
