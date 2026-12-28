import { apiFetch } from '@/utils/api-client';
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useIsSuperAdmin } from '@/hooks/useIsSuperAdmin';
import { useMetaWhatsAppSignup } from '@/hooks/useMetaWhatsAppSignup';
import { launchWhatsAppSignup, normalizeWhatsAppPhone, readStoredCapture, clearStoredCapture } from '@/utils/whatsappEmbeddedSignup';
import { obtenerPerfilClinica, obtenerRolesPorTipo, TipoClinicaId } from '@/lib/especialidades-clinica';
import GeneralDataBlock from './components/GeneralDataBlock';
import WhatsAppConnectBlock from './components/WhatsAppConnectBlock';
import DoctorsBlock from './components/DoctorsBlock';
import AccessBlock from './components/AccessBlock';
import Toast from './components/Toast';
import {
  AccessFormData,
  ClinicaFormData,
  DIAS_SEMANA,
  DoctorForm,
  HORARIO_POR_DEFECTO,
  HorarioAtencion,
  HorarioDia,
} from './types';

const createDoctor = (defaultRol = 'fisioterapeuta'): DoctorForm => ({
  id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  nombre: '',
  id_calendario_google: '',
  especialidad: '',
  rol: defaultRol,
});

interface CreatedSummary {
  clinicId: number;
  clinicName: string;
  accessEmail: string;
  accessPassword: string;
  doctores: Array<{ id_trabajador: number; nombre: string; especialidad: string; pin: string }>;
}

export default function NuevaClinicaPage() {
  const navigate = useNavigate();
  const { isSuperAdmin, loading: accessLoading } = useIsSuperAdmin();

  const [clinica, setClinica] = useState<ClinicaFormData>({
    nombre_clinica: '',
    tipo_clinica: 'fisioterapia_policlinica',
    telefono: '',
    email: '',
    phone_number_id: '',
    waba_id: '',
    display_phone_number: '',
    verified_name: '',
    direccion: '',
    ciudad: '',
    maps: '',
    timezone: 'Europe/Madrid',
    horas_recordatorio: 24,
    duracion_cita_minutos: 45,
    horario_atencion: { ...HORARIO_POR_DEFECTO },
  });
  const [doctores, setDoctores] = useState<DoctorForm[]>([createDoctor('fisioterapeuta')]);
  const [access, setAccess] = useState<AccessFormData>({ email: '', password: '' });
  const [serviceAccountEmail, setServiceAccountEmail] = useState<string | null>(null);
  const [createdSummary, setCreatedSummary] = useState<CreatedSummary | null>(null);
  const [copiedCredentials, setCopiedCredentials] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [whatsappLinked, setWhatsappLinked] = useState(false);
  const [whatsappConnecting, setWhatsappConnecting] = useState(false);
  const [whatsappError, setWhatsappError] = useState('');

  useEffect(() => {
    if (!isSuperAdmin) return;
    apiFetch('/api/admin/clinicas')
      .then((r) => r.json())
      .then((d) => {
        if (d?.success && d.serviceAccountEmail) {
          setServiceAccountEmail(d.serviceAccountEmail);
        }
      })
      .catch(() => {});
  }, [isSuperAdmin]);

  // Listener unificado del Meta Embedded Signup: captura el WABA ID y el Phone
  // Number ID del evento y avisa al backend de ClinicNova (Vercel) para el
  // aprovisionamiento. Al crear una clínica nueva todavía no existe el id, así
  // que clinic_id se envía como null.
  useMetaWhatsAppSignup({
    clinicId: null,
    setPhoneNumberId: (value) => setClinica((prev) => ({ ...prev, phone_number_id: value })),
    setWabaId: (value) => setClinica((prev) => ({ ...prev, waba_id: value })),
    onSuccess: (data) => {
      setWhatsappLinked(true);
      setWhatsappError('');
      setWhatsappConnecting(false);
      const resData = (data?.result as any)?.data;
      if (resData?.display_phone_number || resData?.phone) {
        const phone = String(resData.display_phone_number || resData.phone).replace(/\D/g, '');
        setClinica((prev) => ({
          ...prev,
          display_phone_number: resData.display_phone_number || resData.phone || prev.display_phone_number,
          telefono: prev.telefono || phone,
        }));
      }
      setToast({
        type: 'success',
        message: '¡WhatsApp conectado con éxito a ClinicNova! WABA ID y Phone ID listos para guardar.',
      });
    },
  });

  // Relleno automático: si el flujo de Meta se cerró en el móvil y el mensaje no
  // llegó a esta pestaña en el momento, recuperamos la captura guardada en la
  // sesión. Se reintenta al volver a la pestaña (focus) y al recargar, así el
  // Phone Number ID y el WABA aparecen solos sin repetir la conexión.
  useEffect(() => {
    const applyCapture = () => {
      const stored = readStoredCapture();
      if (!stored) return;
      if (!stored.phoneNumberId && !stored.wabaId) return;
      setClinica((prev) => ({
        ...prev,
        phone_number_id: prev.phone_number_id || stored.phoneNumberId,
        waba_id: prev.waba_id || stored.wabaId,
        display_phone_number: prev.display_phone_number || stored.displayPhoneNumber,
        verified_name: prev.verified_name || stored.verifiedName,
        telefono: prev.telefono || normalizeWhatsAppPhone(stored.displayPhoneNumber),
      }));
      setWhatsappLinked(true);
      setWhatsappError('');
    };

    const handleReturn = () => applyCapture();
    window.addEventListener('focus', handleReturn);
    document.addEventListener('visibilitychange', handleReturn);
    applyCapture();

    return () => {
      window.removeEventListener('focus', handleReturn);
      document.removeEventListener('visibilitychange', handleReturn);
    };
  }, []);

  const handleClinicaChange = (field: keyof ClinicaFormData, value: string | number) => {
    setClinica((prev) => ({ ...prev, [field]: value }));
  };

  const handleHorarioChange = (
    dia: keyof HorarioAtencion,
    campo: keyof HorarioDia,
    value: string,
  ) => {
    setClinica((prev) => ({
      ...prev,
      horario_atencion: {
        ...prev.horario_atencion,
        [dia]: { ...prev.horario_atencion[dia], [campo]: value },
      },
    }));
  };

  const handleDoctorChange = (id: string, field: keyof DoctorForm, value: string) => {
    setDoctores((prev) =>
      prev.map((doctor) => (doctor.id === id ? { ...doctor, [field]: value } : doctor)),
    );
  };

  const handleAccessChange = (field: keyof AccessFormData, value: string) => {
    setAccess((prev) => ({ ...prev, [field]: value }));
  };

  const handleWhatsAppConnect = async () => {
    setWhatsappError('');
    setWhatsappConnecting(true);
    try {
      const result = await launchWhatsAppSignup();
      if (result.phoneNumberId) {
        handleClinicaChange('phone_number_id', result.phoneNumberId);
      }
      if (result.wabaId) {
        handleClinicaChange('waba_id', result.wabaId);
      }
      if (result.displayPhoneNumber || result.phoneNumber) {
        const phone = result.displayPhoneNumber || result.phoneNumber;
        handleClinicaChange('display_phone_number', phone);
        if (!clinica.telefono) {
          handleClinicaChange('telefono', phone);
        }
      }
      if (result.phoneNumberId || result.wabaId) {
        setWhatsappLinked(true);
      } else if (!result.wabaId && !result.code) {
        setWhatsappLinked(false);
        setWhatsappError(
          'Meta cerró el flujo sin devolver datos (ni authorization code ni WABA). Revisa que el config_id tenga la Coexistencia activada.',
        );
      }
    } catch (err) {
      // Cancelación del popup: restauramos el botón sin mostrar error.
      if (err instanceof Error && err.name === 'WhatsAppSignupCancelledError') return;
      setWhatsappError(
        err instanceof Error ? err.message : 'No se pudo iniciar la conexión con Meta.',
      );
    } finally {
      setWhatsappConnecting(false);
    }
  };

  const validate = (): string | null => {
    if (!clinica.nombre_clinica.trim()) return 'El nombre de la clínica es obligatorio.';
    if (!clinica.telefono.trim()) return 'El teléfono de WhatsApp es obligatorio.';
    if (!clinica.email.trim()) return 'El email de contacto es obligatorio.';

    if (!doctores.length) return 'Añade al menos un especialista.';
    for (let i = 0; i < doctores.length; i += 1) {
      if (!doctores[i].nombre.trim()) return `El nombre del especialista ${i + 1} es obligatorio.`;
    }

    if (!access.email.trim()) return 'El email de acceso del cliente es obligatorio.';
    if (access.password.length < 6) {
      return 'La contraseña temporal debe tener al menos 6 caracteres.';
    }

    return null;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    try {
      setSubmitting(true);

      const payload = {
        clinica: {
          nombre_clinica: clinica.nombre_clinica.trim(),
          tipo_clinica: clinica.tipo_clinica,
          telefono: clinica.telefono.trim(),
          email: clinica.email.trim(),
          phone_number_id: clinica.phone_number_id.trim() || null,
          waba_id: clinica.waba_id.trim() || null,
          display_phone_number: clinica.display_phone_number.trim() || null,
          verified_name: clinica.verified_name.trim() || null,
          direccion: clinica.direccion.trim() || null,
          ciudad: clinica.ciudad.trim() || null,
          maps: clinica.maps.trim() || null,
          timezone: clinica.timezone,
          horas_recordatorio: Number(clinica.horas_recordatorio) || 24,
          duracion_cita_minutos: Number(clinica.duracion_cita_minutos) || 45,
          horario_atencion: clinica.horario_atencion,
          adelantos_activos: true,
          adelantos_margen_min: 90,
        },
        doctores: doctores.map((doctor) => ({
          nombre: doctor.nombre.trim(),
          id_calendario_google: doctor.id_calendario_google.trim() || null,
          especialidad: doctor.especialidad.trim() || null,
          rol: doctor.rol || obtenerRolesPorTipo(clinica.tipo_clinica)[0]?.value || 'especialista',
        })),
        access: {
          email: access.email.trim(),
          password: access.password,
        },
      };

      const res = await apiFetch('/api/admin/clinicas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'No se pudo crear la clínica. Revisa los datos e inténtalo de nuevo.');
      }

      clearStoredCapture();
      setToast({
        type: 'success',
        message: '¡Clínica creada con acceso real, especialistas y Motor Anti-Huecos activo!',
      });
      setCreatedSummary({
        clinicId: Number(json.clinica?.id_clinica || 0),
        clinicName: payload.clinica.nombre_clinica,
        accessEmail: payload.access.email,
        accessPassword: payload.access.password,
        doctores: Array.isArray(json.doctores) ? json.doctores : [],
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error inesperado al crear la clínica.';
      setError(message);
      setToast({ type: 'error', message });
    } finally {
      setSubmitting(false);
    }
  };

  if (accessLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-teal-500 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-sm text-gray-500">Comprobando permisos...</p>
        </div>
      </div>
    );
  }

  if (!isSuperAdmin) {
    return <Navigate to="/admin/dashboard" replace />;
  }

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <Link
          to="/admin/clinicas"
          className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-teal-600 transition-colors mb-4 cursor-pointer"
        >
          <i className="ri-arrow-left-line"></i>
          Volver a Clínicas
        </Link>
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-teal-50 flex items-center justify-center flex-shrink-0">
            <i className="ri-add-circle-line text-2xl text-teal-600"></i>
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Añadir Nueva Clínica</h1>
            <p className="text-sm text-gray-600 mt-1">
              Onboarding completo: datos de la clínica, profesionales y acceso del cliente en un solo flujo.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="mb-6 p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5">
          <i className="ri-error-warning-line text-red-600 text-lg mt-0.5 flex-shrink-0"></i>
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6 items-start">
        {/* Formulario */}
        <div className="space-y-6">
          <GeneralDataBlock
            data={clinica}
            onChange={handleClinicaChange}
            onHorarioChange={handleHorarioChange}
          />

          <WhatsAppConnectBlock
            phoneNumberId={clinica.phone_number_id}
            wabaId={clinica.waba_id}
            displayPhoneNumber={clinica.display_phone_number}
            verifiedName={clinica.verified_name}
            onChangePhoneNumberId={(value) => handleClinicaChange('phone_number_id', value)}
            onChangeWabaId={(value) => handleClinicaChange('waba_id', value)}
            onConnect={handleWhatsAppConnect}
            connecting={whatsappConnecting}
            linked={whatsappLinked}
            error={whatsappError}
          />

          <DoctorsBlock
            doctores={doctores}
            tipoClinica={clinica.tipo_clinica}
            serviceAccountEmail={serviceAccountEmail}
            onAdd={() => {
              const defaultRol = obtenerRolesPorTipo(clinica.tipo_clinica)[0]?.value || 'especialista';
              setDoctores((prev) => [...prev, createDoctor(defaultRol)]);
            }}
            onRemove={(id) =>
              setDoctores((prev) => (prev.length > 1 ? prev.filter((d) => d.id !== id) : prev))
            }
            onChange={handleDoctorChange}
          />

          <AccessBlock data={access} onChange={handleAccessChange} />

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            <Link
              to="/admin/clinicas"
              className="w-full sm:w-auto text-center px-5 py-2.5 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors whitespace-nowrap"
            >
              Cancelar
            </Link>
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto px-6 py-2.5 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 transition-colors disabled:opacity-60 flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
            >
              {submitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  Creando clínica...
                </>
              ) : (
                <>
                  <i className="ri-check-line text-lg"></i>
                  Crear Clínica
                </>
              )}
            </button>
          </div>
        </div>

        {/* Resumen */}
        <aside className="lg:sticky lg:top-6 space-y-4">
          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <div className="flex items-center gap-2 mb-4">
              <i className="ri-file-list-3-line text-teal-600 text-lg"></i>
              <h3 className="text-sm font-semibold text-gray-900">Resumen del alta</h3>
            </div>

            <dl className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-gray-500">Clínica</dt>
                <dd className="text-gray-900 font-medium text-right truncate max-w-[160px]">
                  {clinica.nombre_clinica.trim() || 'Sin nombre'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-gray-500">Vertical</dt>
                <dd className="text-gray-900 font-medium text-right truncate max-w-[170px]">
                  {obtenerPerfilClinica({ tipo_clinica: clinica.tipo_clinica }).emoji}{' '}
                  {obtenerPerfilClinica({ tipo_clinica: clinica.tipo_clinica }).shortLabel}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-gray-500">WhatsApp</dt>
                <dd className="text-gray-900 font-medium text-right truncate max-w-[160px]">
                  {clinica.telefono.trim() || '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-gray-500">Conexión Meta</dt>
                <dd>
                  {clinica.phone_number_id.trim() ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-semibold">
                      <i className="ri-checkbox-circle-fill"></i>
                      Conectado
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold">
                      Pendiente (opcional)
                    </span>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-gray-500">Doctores</dt>
                <dd className="text-gray-900 font-medium">
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 text-xs font-semibold">
                    {doctores.length}
                  </span>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-gray-500">Zona horaria</dt>
                <dd className="text-gray-900 font-medium text-right">{clinica.timezone}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-gray-500">Recordatorio</dt>
                <dd className="text-gray-900 font-medium">{clinica.horas_recordatorio} h antes</dd>
              </div>
            </dl>

            <div className="mt-5 pt-4 border-t border-gray-100">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">
                Horario semanal
              </p>
              <ul className="space-y-2">
                {DIAS_SEMANA.map((dia) => (
                  <li key={dia.key} className="flex items-center justify-between text-sm">
                    <span className="text-gray-500">{dia.label}</span>
                    <span className="text-gray-800 font-medium">
                      {clinica.horario_atencion[dia.key].inicio} – {clinica.horario_atencion[dia.key].fin}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="flex items-start gap-2.5 p-4 bg-gray-50 border border-gray-200 rounded-xl">
            <i className="ri-shield-keyhole-line text-gray-500 text-lg mt-0.5 flex-shrink-0"></i>
            <p className="text-xs text-gray-600">
              Al guardar se crea la cuenta de acceso, la clínica, sus profesionales y el vínculo con el
              panel del cliente.
            </p>
          </div>
        </aside>
      </form>

      {createdSummary && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-gray-200 shadow-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center text-2xl">
                <i className="ri-checkbox-circle-fill"></i>
              </div>
              <div>
                <h2 className="text-lg font-bold text-gray-900">¡{createdSummary.clinicName} lista!</h2>
                <p className="text-xs text-gray-500">
                  ID #{createdSummary.clinicId} · Guarda estas credenciales y PINs antes de cerrar.
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-sm">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Acceso del Director</p>
              <div className="flex justify-between gap-2">
                <span className="text-gray-500">URL:</span>
                <span className="font-mono font-semibold text-gray-900">https://clinic-nova.com/admin/login</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-gray-500">Email:</span>
                <span className="font-mono font-semibold text-gray-900">{createdSummary.accessEmail}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-gray-500">Contraseña:</span>
                <span className="font-mono font-semibold text-gray-900">{createdSummary.accessPassword}</span>
              </div>
            </div>

            {createdSummary.doctores.length > 0 && (
              <div className="rounded-xl bg-teal-50/70 border border-teal-200 p-4 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-teal-800">
                  PINs iniciales por especialista (uso único)
                </p>
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {createdSummary.doctores.map((doc) => (
                    <div key={doc.id_trabajador} className="flex items-center justify-between text-sm bg-white px-3 py-2 rounded-lg border border-teal-100">
                      <div>
                        <p className="font-semibold text-gray-900">{doc.nombre}</p>
                        <p className="text-[11px] text-gray-500">{doc.especialidad}</p>
                      </div>
                      <span className="font-mono text-base font-extrabold tracking-widest text-teal-800 bg-teal-50 px-2.5 py-0.5 rounded-md border border-teal-200">
                        {doc.pin}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  const lines = [
                    `Acceso ClinicNova — ${createdSummary.clinicName}`,
                    `URL: https://clinic-nova.com/admin/login`,
                    `Email: ${createdSummary.accessEmail}`,
                    `Contraseña temporal: ${createdSummary.accessPassword}`,
                    '',
                    'PINs de especialistas:',
                    ...createdSummary.doctores.map((d) => `- ${d.nombre} (${d.especialidad}): ${d.pin}`),
                  ].join('\n');
                  navigator.clipboard?.writeText(lines);
                  setCopiedCredentials(true);
                  setTimeout(() => setCopiedCredentials(false), 2500);
                }}
                className="flex-1 px-4 py-2.5 rounded-xl border border-gray-300 text-gray-800 font-semibold text-sm hover:bg-gray-50 cursor-pointer"
              >
                {copiedCredentials ? '✓ Credenciales copiadas' : 'Copiar credenciales y PINs'}
              </button>
              <button
                type="button"
                onClick={() => navigate('/admin/clinicas')}
                className="flex-1 px-4 py-2.5 rounded-xl bg-teal-600 text-white font-bold text-sm hover:bg-teal-700 cursor-pointer"
              >
                Ir a Clínicas
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <Toast type={toast.type} message={toast.message} />}
    </div>
  );
}