import { useEffect, useState } from 'react';
import { errorMessage } from '@/utils/errors';
import { apiFetch } from '@/utils/api-client';

const EJEMPLO = `Precios orientativos: primera visita gratuita; limpieza 50 €; blanqueamiento desde 250 €.
Aseguradoras: trabajamos con Adeslas, Sanitas y DKV.
Formas de pago: tarjeta, Bizum y financiación hasta 12 meses sin intereses.
Parking: zona azul en la calle; parking público a 100 m.
Idiomas: atendemos en español e inglés.`;

/** Ajustes del asistente IA que responde preguntas en texto libre por WhatsApp. */
export default function AiAssistantSettings() {
  const [activo, setActivo] = useState(false);
  const [info, setInfo] = useState('');
  const [minutos, setMinutos] = useState(240);
  const [apiOk, setApiOk] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch('/api/clinicas/asistente-ia');
        const json = await res.json();
        if (!json.success) throw new Error(json.error);
        setActivo(json.config.activo);
        setInfo(json.config.info);
        setMinutos(json.config.derivar_minutos);
        setApiOk(json.api_configurada);
      } catch (e) {
        setMsg({ tipo: 'error', texto: errorMessage(e, 'No se pudo cargar la configuración del asistente.') });
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const guardar = async () => {
    setSaving(true);
    setMsg(null);
    try {
      const res = await apiFetch('/api/clinicas/asistente-ia', { method: 'POST', body: JSON.stringify({ activo, info, derivar_minutos: minutos }) });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setMsg({ tipo: 'ok', texto: activo ? 'Asistente activado. Ya responde a las preguntas que el bot no entendía.' : 'Asistente desactivado.' });
    } catch (e) {
      setMsg({ tipo: 'error', texto: errorMessage(e, 'No se pudo guardar.') });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return null;

  return (
    <div className="mt-8 p-5 lg:p-6 rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50/60 to-white">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-gray-900 flex items-center gap-2"><i className="ri-sparkling-2-line text-violet-600"></i> Asistente IA de WhatsApp</h3>
          <p className="text-xs text-gray-600 mt-1 max-w-2xl">
            Responde a las preguntas que el bot no entiende (&ldquo;¿cuánto cuesta una limpieza?&rdquo;, &ldquo;¿trabajáis con Adeslas?&rdquo;) usando solo la información de tu clínica.
            No da consejos médicos: si no sabe algo o es delicado, pausa el bot y deja la conversación a recepción en el Chat.
          </p>
        </div>
        <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
          <input type="checkbox" className="sr-only peer" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
          <div className="w-11 h-6 bg-gray-300 rounded-full peer-checked:bg-violet-600 transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-5"></div>
        </label>
      </div>

      {!apiOk && (
        <div className="mt-3 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
          Falta configurar la variable <code>ANTHROPIC_API_KEY</code> en el servidor. Mientras tanto el bot seguirá funcionando como siempre.
        </div>
      )}

      <div className="mt-4">
        <label className="block text-sm font-semibold text-gray-900 mb-1.5">Información que puede dar el asistente</label>
        <p className="text-xs text-gray-500 mb-2">Precios orientativos, aseguradoras, formas de pago, parking, idiomas... Lo que no esté aquí ni en los datos de la clínica, lo deriva a recepción.</p>
        <textarea rows={6} value={info} onChange={(e) => setInfo(e.target.value)} placeholder={EJEMPLO} className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent text-sm bg-white" />
      </div>

      <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-3">
        <label className="text-sm text-gray-700 flex items-center gap-2">
          Al derivar a recepción, pausar el bot durante
          <select value={minutos} onChange={(e) => setMinutos(Number(e.target.value))} className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm bg-white">
            {[60, 120, 240, 480, 1440].map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${m / 60} h`}</option>)}
          </select>
        </label>
        <button onClick={guardar} disabled={saving} className="sm:ml-auto px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer">
          {saving ? 'Guardando...' : 'Guardar asistente'}
        </button>
      </div>

      {msg && <div className={`mt-3 p-3 rounded-lg text-sm ${msg.tipo === 'ok' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}`}>{msg.texto}</div>}
      <p className="mt-3 text-[11px] text-gray-500">Al activarlo, el texto de las preguntas de los pacientes se envía al proveedor de IA (Anthropic) solo para generar la respuesta. No se envía el historial clínico.</p>
    </div>
  );
}
