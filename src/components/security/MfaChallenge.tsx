import { useState } from 'react';
import { verifyMfaCode } from '@/utils/mfa';

/** Paso de verificación en dos pasos tras introducir correo y contraseña. */
export default function MfaChallenge({ factorId, onVerified, onCancel }: { factorId: string; onVerified: () => void; onCancel: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    const res = await verifyMfaCode(factorId, code);
    setLoading(false);
    if (res.ok) onVerified();
    else setError(res.error || 'No se pudo verificar el código.');
  };

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold tracking-wide uppercase">
          <i className="ri-shield-keyhole-line"></i> Verificación en dos pasos
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Introduce tu código</h1>
        <p className="text-xs text-slate-500">Abre tu app de autenticación (Google Authenticator, Microsoft Authenticator, 1Password...) y escribe el código de 6 dígitos de ClinicNova.</p>
      </div>
      {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
      <form onSubmit={submit} className="space-y-4">
        <input
          autoFocus
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          value={code}
          onChange={(e) => { setCode(e.target.value.replace(/[^\d ]/g, '')); setError(''); }}
          placeholder="123 456"
          className="w-full text-center text-2xl tracking-[0.4em] font-bold px-4 py-3.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-slate-900 focus:border-transparent"
        />
        <button type="submit" disabled={loading || code.replace(/\D/g, '').length !== 6} className="w-full py-3 rounded-xl bg-slate-900 text-white font-bold text-sm disabled:opacity-50 cursor-pointer">
          {loading ? 'Verificando...' : 'Verificar y entrar'}
        </button>
        <button type="button" onClick={onCancel} className="w-full text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer">Usar otra cuenta</button>
      </form>
    </div>
  );
}
