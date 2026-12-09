import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDoctorSession } from '../../../context/DoctorSessionContext';
import { useNoIndex } from '../../../hooks/useNoIndex';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import ClinicNovaLogo from '../../../components/ClinicNovaLogo';
import { apiFetch } from '@/utils/api-client';
import { motivoPinDebil } from '@/utils/pin-rules';

interface DoctorItem {
  id_trabajador: number;
  nombre: string;
  displayName: string;
  especialidad: string;
  palette?: { hex?: string };
  tienePin: boolean;
  bloqueadoMinutos: number;
}

interface DirectorInfo {
  tienePin: boolean;
  bloqueadoMinutos: number;
  migracionPendiente: boolean;
}

type Objetivo = { tipo: 'admin' } | { tipo: 'doctor'; doctor: DoctorItem };
/** pin: introducir PIN · password: contraseña de la cuenta · nuevo / repetir: crear PIN del Director · sinPin: doctor sin PIN */
type Paso = 'pin' | 'password' | 'nuevo' | 'repetir' | 'sinPin';

const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

function iniciales(nombre: string): string {
  const limpio = nombre.replace(/^(Dr\.?|Dra\.?|👨‍⚕️|👩‍⚕️)\s*/i, '').trim();
  const partes = limpio.split(/\s+/).filter(Boolean);
  return ((partes[0]?.[0] || 'D') + (partes[1]?.[0] || '')).toUpperCase();
}

export default function PerfilesSelectorPage() {
  useNoIndex();
  const navigate = useNavigate();
  const { enterAdminWithPin, enterAdminWithPassword, enterDoctorWithPin, logoutClinic } = useDoctorSession();
  const { user } = useCurrentUser();

  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState('');
  const [clinica, setClinica] = useState('');
  const [director, setDirector] = useState<DirectorInfo>({ tienePin: false, bloqueadoMinutos: 0, migracionPendiente: false });
  const [doctores, setDoctores] = useState<DoctorItem[]>([]);

  const [objetivo, setObjetivo] = useState<Objetivo | null>(null);
  const [paso, setPaso] = useState<Paso>('pin');
  const [pin, setPin] = useState('');
  const [pinNuevo, setPinNuevo] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [bloqueoMin, setBloqueoMin] = useState(0);
  const [trabajando, setTrabajando] = useState(false);
  const [vibrar, setVibrar] = useState(0);
  const passwordRef = useRef<HTMLInputElement>(null);

  const pedirPerfiles = useCallback(() => {
    apiFetch('/api/perfiles')
      .then((r) => r.json())
      .then((data) => {
        if (!data.success) throw new Error(data.error || 'No se pudieron cargar los perfiles.');
        setClinica(data.clinica || '');
        setDirector(data.director);
        setDoctores(data.doctores || []);
      })
      .catch((e) => setErrorCarga(e instanceof Error ? e.message : 'No se pudieron cargar los perfiles.'))
      .finally(() => setCargando(false));
  }, []);

  useEffect(() => {
    pedirPerfiles();
  }, [pedirPerfiles]);

  const cargar = () => {
    setCargando(true);
    setErrorCarga('');
    pedirPerfiles();
  };

  const cerrar = useCallback(() => {
    setObjetivo(null);
    setPin('');
    setPinNuevo('');
    setPassword('');
    setError('');
    setAviso('');
    setBloqueoMin(0);
  }, []);

  const fallo = (mensaje: string) => {
    setError(mensaje);
    setPin('');
    setVibrar((v) => v + 1);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(120);
  };

  const abrirDirector = () => {
    cerrar();
    setObjetivo({ tipo: 'admin' });
    if (director.bloqueadoMinutos > 0) setBloqueoMin(director.bloqueadoMinutos);
    if (!director.tienePin) {
      setAviso(
        director.migracionPendiente
          ? 'Entra con la contraseña de la cuenta de la clínica.'
          : 'El Director aún no tiene PIN. Confirma la contraseña de la cuenta para crearlo.',
      );
      setPaso('password');
    } else {
      setPaso('pin');
    }
  };

  const abrirDoctor = (doctor: DoctorItem) => {
    cerrar();
    setObjetivo({ tipo: 'doctor', doctor });
    if (doctor.bloqueadoMinutos > 0) setBloqueoMin(doctor.bloqueadoMinutos);
    setPaso(doctor.tienePin ? 'pin' : 'sinPin');
  };

  useEffect(() => {
    if (paso === 'password') setTimeout(() => passwordRef.current?.focus(), 50);
  }, [paso, objetivo]);

  const irDentro = (tipo: 'admin' | 'doctor') => navigate(tipo === 'admin' ? '/admin/dashboard' : '/admin/citas');

  const verificar = async (valor: string) => {
    if (!objetivo) return;
    setTrabajando(true);
    setError('');
    const res = objetivo.tipo === 'admin'
      ? await enterAdminWithPin(valor)
      : await enterDoctorWithPin(objetivo.doctor.id_trabajador, valor);
    setTrabajando(false);
    if (res.success) {
      irDentro(objetivo.tipo);
      return;
    }
    if (res.bloqueadoMinutos) {
      setBloqueoMin(res.bloqueadoMinutos);
      setPin('');
      setError('');
      return;
    }
    if (res.sinPin && objetivo.tipo === 'admin') {
      setPaso('password');
      setAviso('El Director aún no tiene PIN. Confirma la contraseña de la cuenta para crearlo.');
      setPin('');
      return;
    }
    fallo(res.error || 'PIN incorrecto.');
  };

  const pulsar = (d: string) => {
    if (trabajando || bloqueoMin > 0) return;
    setError('');
    if (paso === 'pin') {
      if (pin.length >= 4) return;
      const siguiente = pin + d;
      setPin(siguiente);
      if (siguiente.length === 4) verificar(siguiente);
    } else if (paso === 'nuevo') {
      if (pin.length >= 4) return;
      const siguiente = pin + d;
      setPin(siguiente);
      if (siguiente.length === 4) {
        const motivo = motivoPinDebil(siguiente);
        if (motivo) {
          fallo(motivo);
          return;
        }
        setPinNuevo(siguiente);
        setPin('');
        setPaso('repetir');
      }
    } else if (paso === 'repetir') {
      if (pin.length >= 4) return;
      const siguiente = pin + d;
      setPin(siguiente);
      if (siguiente.length === 4) {
        if (siguiente !== pinNuevo) {
          setPinNuevo('');
          setPaso('nuevo');
          fallo('Los dos PIN no coinciden. Vuelve a elegirlo.');
          return;
        }
        guardarPinDirector(siguiente);
      }
    }
  };

  const borrar = () => {
    if (trabajando) return;
    setPin((p) => p.slice(0, -1));
    setError('');
  };

  const guardarPinDirector = async (nuevo: string) => {
    setTrabajando(true);
    try {
      const res = await apiFetch('/api/perfiles', { method: 'POST', body: JSON.stringify({ accion: 'configurar_pin_director', pin: nuevo }) });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'No se pudo guardar el PIN.');
      irDentro('admin');
    } catch (e) {
      setPinNuevo('');
      setPaso('nuevo');
      fallo(e instanceof Error ? e.message : 'No se pudo guardar el PIN.');
    } finally {
      setTrabajando(false);
    }
  };

  const enviarPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || trabajando) return;
    setTrabajando(true);
    setError('');
    const res = await enterAdminWithPassword(password);
    setTrabajando(false);
    if (!res.success) {
      setError(res.error || 'La contraseña no es correcta.');
      setVibrar((v) => v + 1);
      return;
    }
    setPassword('');
    setBloqueoMin(0);
    if (res.migracionPendiente) {
      irDentro('admin');
      return;
    }
    // Contraseña correcta: ahora toca elegir el (nuevo) PIN del Director
    setAviso('');
    setPin('');
    setPaso('nuevo');
  };

  // Teclado físico
  useEffect(() => {
    if (!objetivo || paso === 'password' || paso === 'sinPin') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') pulsar(e.key);
      else if (e.key === 'Backspace') borrar();
      else if (e.key === 'Escape') cerrar();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const titulo = (() => {
    if (!objetivo) return '';
    if (paso === 'password') return 'Contraseña de la cuenta';
    if (paso === 'nuevo') return 'Elige el PIN del Director';
    if (paso === 'repetir') return 'Repite el PIN';
    if (paso === 'sinPin') return 'Todavía no tienes PIN';
    return 'Introduce tu PIN';
  })();

  const nombreObjetivo = objetivo?.tipo === 'admin' ? 'Director General' : objetivo?.doctor.displayName || '';
  const colorDoctor = objetivo?.tipo === 'doctor' ? objetivo.doctor.palette?.hex || '#0d9488' : '#0f172a';
  const muestraTeclado = paso === 'pin' || paso === 'nuevo' || paso === 'repetir';

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-50 text-slate-800 flex flex-col font-sans antialiased">
      <style>{`
        @keyframes cn-vibrar { 0%,100%{transform:translateX(0)} 20%{transform:translateX(-10px)} 40%{transform:translateX(9px)} 60%{transform:translateX(-6px)} 80%{transform:translateX(4px)} }
        .cn-vibrar { animation: cn-vibrar .4s ease-in-out; }
        @keyframes cn-subir { from{opacity:0;transform:translateY(16px)} to{opacity:1;transform:none} }
        .cn-subir { animation: cn-subir .22s ease-out; }
      `}</style>

      {/* Cabecera */}
      <header className="w-full px-4 sm:px-8 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <ClinicNovaLogo size="md" />
          {clinica && (
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white border border-slate-200 text-slate-700 truncate max-w-[260px]">
              <i className="ri-hospital-line text-teal-600"></i>
              {clinica}
            </span>
          )}
        </div>
        <button
          onClick={logoutClinic}
          className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors flex items-center gap-1.5 cursor-pointer"
          title="Cerrar la sesión de la clínica en este dispositivo"
        >
          <i className="ri-logout-box-r-line text-sm"></i>
          <span className="hidden sm:inline">Cerrar sesión</span>
        </button>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 pt-6 pb-12 flex flex-col items-center">
        <div className="text-center mb-8 sm:mb-10">
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900">¿Quién va a usar ClinicNova?</h1>
          <p className="mt-2 text-sm sm:text-base text-slate-500">Elige tu perfil e introduce tu PIN de 4 números.</p>
        </div>

        {cargando ? (
          <div className="py-16 flex flex-col items-center gap-3 text-sm text-slate-500">
            <span className="w-8 h-8 border-[3px] border-teal-500/25 border-t-teal-600 rounded-full animate-spin"></span>
            Cargando perfiles…
          </div>
        ) : errorCarga ? (
          <div className="w-full max-w-md text-center rounded-2xl border border-rose-200 bg-rose-50 p-6">
            <p className="text-sm font-semibold text-rose-800">{errorCarga}</p>
            <button onClick={cargar} className="mt-4 px-4 py-2 rounded-xl bg-white border border-rose-200 text-sm font-semibold text-rose-700 cursor-pointer">
              Reintentar
            </button>
          </div>
        ) : (
          <div className="w-full grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
            {/* Director General */}
            <button
              onClick={abrirDirector}
              className="group relative rounded-3xl bg-slate-900 text-white p-5 sm:p-6 flex flex-col items-center text-center shadow-lg shadow-slate-900/10 hover:-translate-y-1 hover:shadow-xl transition-all cursor-pointer focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-300"
            >
              <span className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-amber-300 to-amber-500 text-slate-900 flex items-center justify-center shadow-md mb-4 group-hover:scale-105 transition-transform">
                <i className="ri-shield-star-fill text-3xl sm:text-4xl"></i>
              </span>
              <span className="text-sm sm:text-base font-bold">Director General</span>
              <span className="text-[11px] sm:text-xs text-slate-400 mt-0.5">Acceso completo</span>
              {director.bloqueadoMinutos > 0 ? (
                <span className="mt-3 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-200">Bloqueado {director.bloqueadoMinutos} min</span>
              ) : !director.tienePin ? (
                <span className="mt-3 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200">Crear PIN</span>
              ) : null}
            </button>

            {doctores.map((d) => {
              const color = d.palette?.hex || '#0d9488';
              return (
                <button
                  key={d.id_trabajador}
                  onClick={() => abrirDoctor(d)}
                  className="group relative rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 flex flex-col items-center text-center shadow-sm hover:-translate-y-1 hover:shadow-lg hover:border-slate-300 transition-all cursor-pointer focus:outline-none focus-visible:ring-4 focus-visible:ring-teal-200"
                >
                  <span
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl text-white flex items-center justify-center text-xl sm:text-2xl font-bold shadow-md mb-4 group-hover:scale-105 transition-transform"
                    style={{ background: `linear-gradient(135deg, ${color}, ${color}cc)` }}
                  >
                    {iniciales(d.nombre)}
                  </span>
                  <span className="text-sm sm:text-base font-bold text-slate-900 w-full truncate">{d.displayName}</span>
                  <span className="text-[11px] sm:text-xs text-slate-500 mt-0.5 w-full truncate">{d.especialidad}</span>
                  {d.bloqueadoMinutos > 0 ? (
                    <span className="mt-3 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">Bloqueado {d.bloqueadoMinutos} min</span>
                  ) : !d.tienePin ? (
                    <span className="mt-3 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">Sin PIN</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}

        {!cargando && !errorCarga && doctores.length === 0 && (
          <p className="mt-6 text-sm text-slate-500 text-center max-w-md">
            Aún no hay doctores en esta clínica. Entra como Director y añádelos desde <strong>Equipo &amp; PINs</strong>.
          </p>
        )}

        <p className="mt-10 text-xs text-slate-400 text-center max-w-md leading-relaxed">
          Al terminar, pulsa <span className="font-semibold text-slate-600">Cambiar perfil</span> para que el siguiente compañero entre con su PIN sin volver a iniciar sesión.
        </p>
      </main>

      {/* Panel del PIN */}
      {objetivo && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm" onClick={cerrar}>
          <div
            className="cn-subir w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl px-6 pt-5 pb-7 sm:p-7 relative"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`${titulo} · ${nombreObjetivo}`}
          >
            <div className="sm:hidden mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-200" />
            <button
              onClick={cerrar}
              className="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-100 text-slate-500 hover:text-slate-800 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
              aria-label="Cerrar"
            >
              <i className="ri-close-line text-lg"></i>
            </button>

            <div className="flex flex-col items-center text-center">
              <span
                className="w-16 h-16 rounded-2xl flex items-center justify-center text-xl font-bold text-white shadow-md"
                style={{ background: objetivo.tipo === 'admin' ? '#0f172a' : `linear-gradient(135deg, ${colorDoctor}, ${colorDoctor}cc)` }}
              >
                {objetivo.tipo === 'admin' ? <i className="ri-shield-star-fill text-3xl text-amber-400"></i> : iniciales(objetivo.doctor.nombre)}
              </span>
              <p className="mt-3 text-base font-bold text-slate-900">{nombreObjetivo}</p>
              <p className="text-sm text-slate-500">{titulo}</p>
            </div>

            {/* Bloqueo por intentos */}
            {bloqueoMin > 0 && (
              <div className="mt-5 rounded-2xl bg-rose-50 border border-rose-200 p-4 text-center">
                <i className="ri-lock-2-line text-2xl text-rose-600"></i>
                <p className="mt-1 text-sm font-bold text-rose-800">Demasiados intentos</p>
                <p className="text-xs text-rose-700 mt-0.5">Por seguridad, espera {bloqueoMin} {bloqueoMin === 1 ? 'minuto' : 'minutos'} y vuelve a probar.</p>
                {objetivo.tipo === 'admin' && (
                  <button onClick={() => { setBloqueoMin(0); setPaso('password'); setAviso('Con la contraseña de la cuenta puedes desbloquearlo y crear un PIN nuevo.'); }} className="mt-3 text-xs font-semibold text-rose-700 underline cursor-pointer">
                    Desbloquear con la contraseña de la cuenta
                  </button>
                )}
              </div>
            )}

            {/* Doctor sin PIN */}
            {paso === 'sinPin' && (
              <div className="mt-5 rounded-2xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900 text-center leading-relaxed">
                Pide a la dirección que te asigne un PIN en <strong>Equipo &amp; PINs</strong>. Después podrás entrar desde aquí.
              </div>
            )}

            {/* Contraseña de la cuenta (Director) */}
            {paso === 'password' && bloqueoMin === 0 && (
              <form onSubmit={enviarPassword} className={`mt-5 space-y-3 ${vibrar ? 'cn-vibrar' : ''}`} key={`pw-${vibrar}`}>
                {aviso && <p className="text-xs text-slate-600 text-center leading-relaxed">{aviso}</p>}
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-500 truncate">
                  <i className="ri-mail-line mr-1"></i>{user.email || 'Cuenta de la clínica'}
                </div>
                <input
                  ref={passwordRef}
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); setError(''); }}
                  placeholder="Contraseña"
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
                />
                {error && <p className="text-xs font-semibold text-rose-600 text-center">{error}</p>}
                <button
                  type="submit"
                  disabled={!password || trabajando}
                  className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                >
                  {trabajando && <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>}
                  Continuar
                </button>
                {director.tienePin && (
                  <button type="button" onClick={() => { setPaso('pin'); setError(''); setAviso(''); }} className="w-full text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer">
                    Volver al PIN
                  </button>
                )}
              </form>
            )}

            {/* Teclado */}
            {muestraTeclado && bloqueoMin === 0 && (
              <>
                {paso !== 'pin' && (
                  <p className="mt-4 text-xs text-slate-500 text-center leading-relaxed">
                    {paso === 'nuevo' ? 'Que no sea fácil de adivinar: nada de 0000, 1234 ni 1212.' : 'Escríbelo otra vez para confirmarlo.'}
                  </p>
                )}

                <div key={vibrar} className={`mt-5 flex items-center justify-center gap-4 ${vibrar ? 'cn-vibrar' : ''}`}>
                  {[0, 1, 2, 3].map((i) => (
                    <span
                      key={i}
                      className={`w-4 h-4 rounded-full transition-all duration-150 ${pin.length > i ? 'scale-110' : 'bg-slate-200'}`}
                      style={pin.length > i ? { background: colorDoctor } : undefined}
                    />
                  ))}
                </div>

                <p className={`mt-3 min-h-[20px] text-xs font-semibold text-center ${error ? 'text-rose-600' : 'text-slate-400'}`} aria-live="polite">
                  {error || (trabajando ? 'Comprobando…' : '')}
                </p>

                <div className="mt-2 grid grid-cols-3 gap-3 max-w-[280px] mx-auto">
                  {TECLAS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => pulsar(d)}
                      disabled={trabajando}
                      className="h-16 rounded-2xl bg-slate-100 hover:bg-slate-200 active:bg-slate-300 active:scale-95 text-2xl font-semibold text-slate-900 transition-all cursor-pointer select-none disabled:opacity-60"
                    >
                      {d}
                    </button>
                  ))}
                  <span />
                  <button
                    type="button"
                    onClick={() => pulsar('0')}
                    disabled={trabajando}
                    className="h-16 rounded-2xl bg-slate-100 hover:bg-slate-200 active:bg-slate-300 active:scale-95 text-2xl font-semibold text-slate-900 transition-all cursor-pointer select-none disabled:opacity-60"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    onClick={borrar}
                    disabled={trabajando || pin.length === 0}
                    className="h-16 rounded-2xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 active:scale-95 text-2xl transition-all cursor-pointer select-none disabled:opacity-30 flex items-center justify-center"
                    aria-label="Borrar"
                  >
                    <i className="ri-delete-back-2-line"></i>
                  </button>
                </div>

                {paso === 'pin' && (
                  <p className="mt-5 text-center text-xs text-slate-500">
                    {objetivo.tipo === 'admin' ? (
                      <button type="button" onClick={() => { setPaso('password'); setPin(''); setError(''); setAviso('Confirma la contraseña de la cuenta para crear un PIN nuevo.'); }} className="font-semibold text-slate-700 hover:text-slate-900 underline underline-offset-2 cursor-pointer">
                        ¿Has olvidado el PIN?
                      </button>
                    ) : (
                      <>¿Has olvidado el PIN? Pide a la dirección uno nuevo en <strong>Equipo &amp; PINs</strong>.</>
                    )}
                  </p>
                )}
                {(paso === 'nuevo' || paso === 'repetir') && (
                  <p className="mt-5 text-center">
                    <button type="button" onClick={() => irDentro('admin')} className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer">
                      Ahora no, entrar sin crear PIN
                    </button>
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
