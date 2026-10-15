import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDoctorSession } from '../../../context/DoctorSessionContext';
import { useNoIndex } from '../../../hooks/useNoIndex';
import ClinicNovaLogo from '../../../components/ClinicNovaLogo';

interface DoctorItem {
  id_trabajador: number;
  nombre: string;
  displayName?: string;
  especialidad: string;
  palette?: {
    dot: string;
    bg: string;
    text: string;
    border: string;
    badge: string;
  };
}

export default function PerfilesSelectorPage() {
  useNoIndex();
  const navigate = useNavigate();
  const { enterAdminWithPin, enterDoctorWithPin, logoutClinic } = useDoctorSession();

  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [loadingDoctors, setLoadingDoctors] = useState(true);

  // Perfil seleccionado para ingresar PIN
  const [selectedTarget, setSelectedTarget] = useState<{
    type: 'admin' | 'doctor';
    id?: number;
    name: string;
    role: string;
    avatarText: string;
    bgColor: string;
    textColor: string;
  } | null>(null);

  const [pin, setPin] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isShaking, setIsShaking] = useState(false);

  // Cargar lista de doctores oficiales de la clínica
  useEffect(() => {
    const fetchDoctors = async () => {
      try {
        const res = await fetch('/api/clinicas/equipo');
        const data = await res.json();
        if (data.success && Array.isArray(data.doctors)) {
          setDoctors(data.doctors);
        } else {
          // Fallback por defecto si no hay conexión
          setDoctors([
            { id_trabajador: 1, nombre: 'Jose', displayName: '👨‍⚕️ Dr. Jose', especialidad: 'Odontología General' },
            { id_trabajador: 2, nombre: 'Manuel', displayName: '👨‍⚕️ Dr. Manuel', especialidad: 'Cirugía e Implantes' },
          ]);
        }
      } catch (err) {
        console.error('Error cargando equipo para perfiles:', err);
        setDoctors([
          { id_trabajador: 1, nombre: 'Jose', displayName: '👨‍⚕️ Dr. Jose', especialidad: 'Odontología General' },
          { id_trabajador: 2, nombre: 'Manuel', displayName: '👨‍⚕️ Dr. Manuel', especialidad: 'Cirugía e Implantes' },
        ]);
      } finally {
        setLoadingDoctors(false);
      }
    };

    fetchDoctors();
  }, []);

  const triggerShake = () => {
    setIsShaking(true);
    setTimeout(() => setIsShaking(false), 500);
  };

  const handleVerify = useCallback(async (pinToVerify: string) => {
    if (!selectedTarget || pinToVerify.length !== 4) return;
    setVerifying(true);
    setErrorMessage('');

    try {
      if (selectedTarget.type === 'admin') {
        const res = await enterAdminWithPin(pinToVerify);
        if (res.success) {
          navigate('/admin/dashboard');
        } else {
          triggerShake();
          setErrorMessage(res.error || 'PIN incorrecto. (PIN Maestro: 0000)');
          setPin('');
        }
      } else if (selectedTarget.type === 'doctor' && selectedTarget.id) {
        const res = await enterDoctorWithPin(selectedTarget.id, pinToVerify);
        if (res.success) {
          navigate('/admin/citas');
        } else {
          triggerShake();
          setErrorMessage(res.error || 'PIN incorrecto. Consulta con el director de la clínica.');
          setPin('');
        }
      }
    } catch (err: any) {
      triggerShake();
      setErrorMessage(err.message || 'Error de conexión al verificar PIN');
      setPin('');
    } finally {
      setVerifying(false);
    }
  }, [selectedTarget, enterAdminWithPin, enterDoctorWithPin, navigate]);

  const handleDigit = (digit: string) => {
    if (verifying) return;
    if (pin.length < 4) {
      const nextPin = pin + digit;
      setPin(nextPin);
      setErrorMessage('');
      if (nextPin.length === 4) {
        handleVerify(nextPin);
      }
    }
  };

  const handleBackspace = () => {
    if (verifying) return;
    setPin((prev) => prev.slice(0, -1));
    setErrorMessage('');
  };

  const handleCloseModal = () => {
    setSelectedTarget(null);
    setPin('');
    setErrorMessage('');
  };

  // Escuchar teclado físico
  useEffect(() => {
    if (!selectedTarget) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        handleBackspace();
      } else if (e.key === 'Escape') {
        handleCloseModal();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedTarget, pin, verifying]);

  const handleSelectAdmin = () => {
    setSelectedTarget({
      type: 'admin',
      name: 'Director General',
      role: 'Acceso Total · Dirección',
      avatarText: '👑',
      bgColor: 'bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900',
      textColor: 'text-amber-400',
    });
    setPin('');
    setErrorMessage('');
  };

  const handleSelectDoctor = (doc: DoctorItem) => {
    const cleanName = doc.displayName || (doc.nombre.startsWith('Dr') ? doc.nombre : `Dr. ${doc.nombre}`);
    setSelectedTarget({
      type: 'doctor',
      id: doc.id_trabajador,
      name: cleanName,
      role: doc.especialidad || 'Especialista Médico',
      avatarText: doc.nombre.charAt(0).toUpperCase(),
      bgColor: 'bg-gradient-to-br from-teal-700 to-sky-900',
      textColor: 'text-white',
    });
    setPin('');
    setErrorMessage('');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between selection:bg-teal-500 selection:text-white relative overflow-hidden font-sans">
      {/* Luces y ambientación de fondo (Glow sutil) */}
      <div className="absolute -top-40 -left-40 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-sky-500/10 rounded-full blur-3xl pointer-events-none"></div>

      {/* Header Superior */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 flex items-center justify-between z-10 border-b border-slate-800/80">
        <div className="flex items-center gap-3">
          <ClinicNovaLogo size="md" />
          <div className="hidden sm:block h-5 w-[1px] bg-slate-800"></div>
          <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-teal-950/80 border border-teal-500/30 text-teal-300">
            <span className="w-2 h-2 rounded-full bg-teal-400 animate-pulse"></span>
            Terminal Clínico Activo
          </span>
        </div>

        <button
          onClick={logoutClinic}
          className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-400 hover:text-rose-400 hover:bg-rose-950/30 border border-slate-800 hover:border-rose-900/50 transition-all flex items-center gap-2 cursor-pointer"
          title="Cerrar la sesión de la clínica en este ordenador"
        >
          <i className="ri-logout-box-r-line"></i>
          <span>Cerrar sesión de la clínica</span>
        </button>
      </header>

      {/* Contenido Central: Selector de Perfiles */}
      <main className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12 flex-1 flex flex-col justify-center items-center z-10">
        <div className="text-center max-w-xl mx-auto mb-10 sm:mb-14 space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-slate-800/80 text-slate-300 border border-slate-700/60 shadow-xs">
            <i className="ri-shield-user-line text-teal-400"></i>
            Acceso Rápido por PIN
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
            ¿Quién está pasando consulta hoy?
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            Selecciona tu perfil de usuario e introduce tu PIN de 4 dígitos para acceder a tu plataforma personalizada.
          </p>
        </div>

        {/* Rejilla de Perfiles */}
        <div className="w-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 max-w-4xl">
          {/* TARJETA 1: DIRECTOR GENERAL / ADMIN */}
          <div
            onClick={handleSelectAdmin}
            className="group relative bg-slate-900/90 hover:bg-slate-850 border border-slate-800 hover:border-amber-500/50 rounded-2xl p-6 sm:p-7 flex flex-col items-center text-center transition-all duration-200 hover:shadow-2xl hover:shadow-amber-500/10 hover:-translate-y-1 cursor-pointer"
          >
            <div className="absolute top-4 right-4">
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300">
                Dirección
              </span>
            </div>

            <div className="w-20 h-20 sm:w-22 sm:h-22 rounded-2xl bg-gradient-to-tr from-amber-500 via-amber-600 to-amber-400 text-slate-950 flex items-center justify-center text-3xl font-extrabold shadow-lg shadow-amber-500/20 mb-4 group-hover:scale-105 transition-transform">
              <i className="ri-shield-star-fill text-3xl sm:text-4xl"></i>
            </div>

            <h3 className="text-lg font-bold text-white group-hover:text-amber-300 transition-colors">
              Director General
            </h3>
            <p className="text-xs text-slate-400 mt-1 mb-4">
              Panel completo, métricas, facturación y todos los doctores
            </p>

            <div className="mt-auto pt-3 w-full border-t border-slate-800/80 flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-400 group-hover:text-amber-400">
              <i className="ri-key-2-line"></i>
              <span>Entrar con PIN Maestro</span>
            </div>
          </div>

          {/* TARJETAS 2, 3...: DOCTORES / ESPECIALISTAS */}
          {loadingDoctors ? (
            <div className="col-span-1 sm:col-span-2 flex items-center justify-center py-12">
              <div className="w-8 h-8 border-3 border-teal-500/30 border-t-teal-400 rounded-full animate-spin"></div>
            </div>
          ) : (
            doctors.map((doc) => {
              const cleanName = doc.displayName || (doc.nombre.startsWith('Dr') ? doc.nombre : `Dr. ${doc.nombre}`);
              const initials = doc.nombre.replace(/^(Dr\.|Dra\.|👨‍⚕️|👩‍⚕️)\s*/i, '').trim().charAt(0) || 'D';

              return (
                <div
                  key={doc.id_trabajador}
                  onClick={() => handleSelectDoctor(doc)}
                  className="group relative bg-slate-900/90 hover:bg-slate-850 border border-slate-800 hover:border-teal-500/50 rounded-2xl p-6 sm:p-7 flex flex-col items-center text-center transition-all duration-200 hover:shadow-2xl hover:shadow-teal-500/10 hover:-translate-y-1 cursor-pointer"
                >
                  <div className="absolute top-4 right-4">
                    <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-teal-500/10 border border-teal-500/30 text-teal-300">
                      Doctor
                    </span>
                  </div>

                  <div className="w-20 h-20 sm:w-22 sm:h-22 rounded-2xl bg-gradient-to-tr from-teal-600 via-teal-700 to-sky-700 text-white flex items-center justify-center text-2xl sm:text-3xl font-extrabold shadow-lg shadow-teal-500/20 mb-4 group-hover:scale-105 transition-transform">
                    {initials}
                  </div>

                  <h3 className="text-lg font-bold text-white group-hover:text-teal-300 transition-colors">
                    {cleanName}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1 mb-4 truncate w-full">
                    {doc.especialidad || 'Odontología General'}
                  </p>

                  <div className="mt-auto pt-3 w-full border-t border-slate-800/80 flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-400 group-hover:text-teal-400">
                    <i className="ri-lock-password-line"></i>
                    <span>Entrar con PIN de 4 dígitos</span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Nota explicativa de flujo de trabajo */}
        <div className="mt-12 text-center max-w-lg">
          <p className="text-xs text-slate-500 leading-relaxed">
            💡 <strong className="text-slate-400">Modo Terminal de Clínica:</strong> Al terminar la consulta, pulsa en el botón superior <span className="text-slate-300 font-medium">"Cambiar Perfil"</span> para volver a esta pantalla al instante sin tener que volver a escribir usuario y contraseña.
          </p>
        </div>
      </main>

      {/* Footer Discreto */}
      <footer className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 text-center text-[11px] text-slate-600 border-t border-slate-900">
        ClinicNova Medical Suite · Sistema Multi-operador Seguro
      </footer>

      {/* ============================================================== */}
      {/* MODAL TECLADO NUMÉRICO DE ENTRADA DE PIN                        */}
      {/* ============================================================== */}
      {selectedTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
          <div
            className={`w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-7 shadow-2xl flex flex-col items-center relative ${
              isShaking ? 'animate-bounce' : ''
            }`}
          >
            {/* Botón cerrar modal */}
            <button
              onClick={handleCloseModal}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700 flex items-center justify-center transition-colors cursor-pointer"
            >
              <i className="ri-close-line text-lg"></i>
            </button>

            {/* Cabecera del Perfil Seleccionado */}
            <div className={`w-16 h-16 rounded-2xl ${selectedTarget.bgColor} ${selectedTarget.textColor} flex items-center justify-center text-2xl font-bold shadow-md mb-3`}>
              {selectedTarget.avatarText}
            </div>

            <h3 className="text-lg font-bold text-white text-center">
              {selectedTarget.name}
            </h3>
            <p className="text-xs text-slate-400 text-center mb-6">
              {selectedTarget.role}
            </p>

            {/* Indicadores de PIN (4 bolitas) */}
            <div className="flex items-center justify-center gap-3.5 mb-6">
              {[0, 1, 2, 3].map((idx) => {
                const filled = pin.length > idx;
                return (
                  <div
                    key={idx}
                    className={`w-4 h-4 rounded-full transition-all duration-200 ${
                      filled
                        ? selectedTarget.type === 'admin'
                          ? 'bg-amber-400 ring-4 ring-amber-400/20 scale-110'
                          : 'bg-teal-400 ring-4 ring-teal-400/20 scale-110'
                        : 'border-2 border-slate-700 bg-slate-800/60'
                    }`}
                  />
                );
              })}
            </div>

            {/* Mensaje de Error */}
            {errorMessage ? (
              <div className="mb-4 text-xs font-semibold text-rose-400 bg-rose-950/60 border border-rose-900/60 rounded-xl px-3 py-1.5 text-center animate-fade-in">
                {errorMessage}
              </div>
            ) : (
              <p className="text-[11px] text-slate-400 mb-4 text-center">
                {selectedTarget.type === 'admin'
                  ? 'Introduce el PIN Maestro de administración (Por defecto: 0000)'
                  : 'Introduce tu PIN de 4 dígitos para abrir tu agenda'}
              </p>
            )}

            {/* Teclado Numérico */}
            <div className="grid grid-cols-3 gap-2.5 w-full max-w-[260px] mb-4">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => handleDigit(digit)}
                  disabled={verifying}
                  className="h-13 rounded-2xl bg-slate-800/80 hover:bg-slate-750 active:bg-slate-700 text-white font-bold text-xl border border-slate-750 transition-all shadow-xs flex items-center justify-center cursor-pointer select-none"
                >
                  {digit}
                </button>
              ))}

              <button
                type="button"
                onClick={() => setPin('')}
                disabled={verifying}
                className="h-13 rounded-2xl bg-slate-850 hover:bg-slate-800 text-slate-400 hover:text-slate-200 text-xs font-bold border border-slate-800 transition-all flex items-center justify-center cursor-pointer select-none"
              >
                Limpiar
              </button>

              <button
                type="button"
                onClick={() => handleDigit('0')}
                disabled={verifying}
                className="h-13 rounded-2xl bg-slate-800/80 hover:bg-slate-750 active:bg-slate-700 text-white font-bold text-xl border border-slate-750 transition-all shadow-xs flex items-center justify-center cursor-pointer select-none"
              >
                0
              </button>

              <button
                type="button"
                onClick={handleBackspace}
                disabled={verifying}
                className="h-13 rounded-2xl bg-slate-850 hover:bg-slate-800 text-slate-400 hover:text-rose-400 text-lg border border-slate-800 transition-all flex items-center justify-center cursor-pointer select-none"
              >
                <i className="ri-delete-back-2-line"></i>
              </button>
            </div>

            {/* Estado Verificando */}
            {verifying && (
              <div className="flex items-center gap-2 text-xs font-semibold text-teal-400 py-1">
                <span className="w-3.5 h-3.5 border-2 border-teal-400/30 border-t-teal-400 rounded-full animate-spin"></span>
                <span>Verificando PIN...</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
