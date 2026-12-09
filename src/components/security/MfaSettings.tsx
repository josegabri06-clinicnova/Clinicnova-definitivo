import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { logAccess } from '@/utils/api-client';
import { verifyMfaCode } from '@/utils/mfa';

interface Factor { id: string; friendly_name?: string | null; status: string; created_at: string }

/** Activación / desactivación de la verificación en dos pasos (TOTP) con Supabase Auth. */
export default function MfaSettings() {
  const [factors, setFactors] = useState<Factor[]>([]);
  const [loading, setLoading] = useState(true);
  const [enrolling, setEnrolling] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);

  const cargar = async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    setFactors(((data?.totp || []) as Factor[]).filter((f) => f.status === 'verified'));
    setLoading(false);
  };

  useEffect(() => {
    let activo = true;
    supabase.auth.mfa.listFactors().then(({ data }) => {
      if (!activo) return;
      setFactors(((data?.totp || []) as Factor[]).filter((f) => f.status === 'verified'));
      setLoading(false);
    });
    return () => { activo = false; };
  }, []);

  const empezar = async () => {
    setMsg(null);
    setBusy(true);
    // Limpia intentos de alta sin terminar para no acumular factores sin verificar
    const { data: all } = await supabase.auth.mfa.listFactors();
    for (const f of (all?.all || []).filter((x) => x.status !== 'verified')) {
      await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `ClinicNova ${new Date().toLocaleDateString('es-ES')}` });
    setBusy(false);
    if (error || !data) {
      setMsg({ tipo: 'error', texto: 'No se pudo iniciar la activación. Comprueba que MFA (TOTP) está habilitado en Supabase Auth.' });
      return;
    }
    setEnrolling({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  };

  const confirmar = async () => {
    if (!enrolling) return;
    setBusy(true);
    const res = await verifyMfaCode(enrolling.id, code);
    setBusy(false);
    if (!res.ok) { setMsg({ tipo: 'error', texto: res.error || 'Código incorrecto.' }); return; }
    logAccess('mfa_activado', 'sesion', 'mfa');
    setEnrolling(null);
    setCode('');
    setMsg({ tipo: 'ok', texto: 'Verificación en dos pasos activada. Desde ahora te pediremos el código al iniciar sesión.' });
    cargar();
  };

  const cancelar = async () => {
    if (enrolling) await supabase.auth.mfa.unenroll({ factorId: enrolling.id });
    setEnrolling(null);
    setCode('');
  };

  const desactivar = async (f: Factor) => {
    if (!window.confirm('¿Desactivar la verificación en dos pasos? Tu cuenta quedará protegida solo con contraseña.')) return;
    setBusy(true);
    const { error } = await supabase.auth.mfa.unenroll({ factorId: f.id });
    setBusy(false);
    if (error) {
      setMsg({ tipo: 'error', texto: 'Para desactivarla tienes que haber entrado con el código en esta sesión. Cierra sesión y vuelve a entrar.' });
      return;
    }
    logAccess('mfa_desactivado', 'sesion', 'mfa');
    setMsg({ tipo: 'ok', texto: 'Verificación en dos pasos desactivada.' });
    cargar();
  };

  const activa = factors.length > 0;

  return (
    <div className="pt-6 border-t border-gray-200">
      <div className="flex items-start justify-between gap-4 mb-3">
        <div>
          <h3 className="text-base font-bold text-gray-900 mb-1 flex items-center gap-2">
            Verificación en dos pasos
            {!loading && (
              <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${activa ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                {activa ? 'Activada' : 'Recomendado'}
              </span>
            )}
          </h3>
          <p className="text-xs text-gray-500">Además de la contraseña, te pediremos un código de tu móvil al iniciar sesión. Muy recomendable si accedes a historias clínicas.</p>
        </div>
      </div>

      {msg && <div className={`mb-3 p-3 rounded-lg text-sm ${msg.tipo === 'ok' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}`}>{msg.texto}</div>}

      {loading ? null : enrolling ? (
        <div className="p-4 rounded-xl border border-gray-200 bg-gray-50 grid md:grid-cols-[180px_1fr] gap-5 items-start">
          <img src={enrolling.qr} alt="Código QR para la app de autenticación" className="w-[180px] h-[180px] bg-white rounded-lg border border-gray-200 p-2" />
          <div className="space-y-3 text-sm">
            <ol className="list-decimal pl-5 space-y-1 text-gray-700">
              <li>Abre tu app de autenticación (Google Authenticator, Microsoft Authenticator, 1Password...).</li>
              <li>Escanea el código QR. Si no puedes, introduce esta clave: <code className="px-1.5 py-0.5 rounded bg-white border border-gray-200 text-xs break-all">{enrolling.secret}</code></li>
              <li>Escribe el código de 6 dígitos que aparece en la app.</li>
            </ol>
            <div className="flex gap-2">
              <input inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ''))} placeholder="123456" className="w-36 px-3 py-2.5 border border-gray-300 rounded-lg text-center tracking-widest font-bold" />
              <button onClick={confirmar} disabled={busy || code.replace(/\D/g, '').length !== 6} className="px-4 py-2.5 rounded-lg bg-teal-600 text-white font-semibold disabled:opacity-50 cursor-pointer">Activar</button>
              <button onClick={cancelar} className="px-4 py-2.5 rounded-lg border border-gray-300 text-gray-700 font-semibold cursor-pointer">Cancelar</button>
            </div>
          </div>
        </div>
      ) : activa ? (
        <div className="space-y-2">
          {factors.map((f) => (
            <div key={f.id} className="flex items-center justify-between p-3 rounded-lg border border-gray-200 text-sm">
              <span><i className="ri-smartphone-line text-teal-600"></i> {f.friendly_name || 'App de autenticación'} · desde {new Date(f.created_at).toLocaleDateString('es-ES')}</span>
              <button onClick={() => desactivar(f)} disabled={busy} className="text-xs font-semibold text-rose-600 hover:text-rose-700 cursor-pointer">Desactivar</button>
            </div>
          ))}
        </div>
      ) : (
        <button onClick={empezar} disabled={busy} className="px-5 py-2.5 rounded-lg bg-gray-900 text-white text-sm font-semibold hover:bg-gray-800 disabled:opacity-50 cursor-pointer flex items-center gap-2">
          <i className="ri-shield-keyhole-line"></i> Activar verificación en dos pasos
        </button>
      )}
    </div>
  );
}
