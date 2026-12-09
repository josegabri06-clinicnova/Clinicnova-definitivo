import { useEffect, useState } from 'react';
import { errorMessage } from '@/utils/errors';
import { apiFetch } from '@/utils/api-client';

interface Plantilla {
  nombre: string;
  descripcion: string;
  estado: string;
  nombreEnMeta: string | null;
  motivoRechazo: string | null;
  sePuedeCrear: boolean;
}

const ESTADOS: Record<string, { label: string; cls: string }> = {
  APPROVED: { label: 'Aprobada', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  PENDING: { label: 'En revisión de Meta', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  IN_APPEAL: { label: 'En revisión de Meta', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  REJECTED: { label: 'Rechazada', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  PAUSED: { label: 'Pausada por Meta', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
  DISABLED: { label: 'Desactivada por Meta', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
  FALTA: { label: 'Falta en Meta', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

/** Estado de las plantillas de WhatsApp en Meta y botón para crear las que faltan. */
export default function WhatsAppTemplatesSettings() {
  const [plantillas, setPlantillas] = useState<Plantilla[] | null>(null);
  const [cargando, setCargando] = useState(true);
  const [creando, setCreando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);

  useEffect(() => {
    apiFetch('/api/whatsapp/plantillas')
      .then((res) => res.json())
      .then((json) => {
        if (!json.success) throw new Error(json.error);
        setPlantillas(json.plantillas);
      })
      .catch((e) => setMsg({ tipo: 'error', texto: errorMessage(e, 'No se pudo consultar Meta.') }))
      .finally(() => setCargando(false));
  }, []);

  const faltan = (plantillas || []).filter((p) => p.sePuedeCrear);

  const crear = async () => {
    setCreando(true);
    setMsg(null);
    try {
      const res = await apiFetch('/api/whatsapp/plantillas', { method: 'POST', body: JSON.stringify({}) });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setPlantillas(json.plantillas);
      const resultados = (json.resultados || []) as Array<{ nombre: string; ok: boolean; error?: string }>;
      const fallos = resultados.filter((r) => !r.ok);
      if (fallos.length === 0) {
        setMsg({
          tipo: 'ok',
          texto: `Creadas ${resultados.length} plantillas. Meta suele revisarlas en minutos (a veces hasta 24 h); mientras tanto ClinicNova usa los mensajes de respaldo.`,
        });
      } else {
        setMsg({
          tipo: 'error',
          texto: `No se pudieron crear: ${fallos.map((f) => `${f.nombre} (${f.error})`).join('; ')}`,
        });
      }
    } catch (e) {
      setMsg({ tipo: 'error', texto: errorMessage(e, 'No se pudieron crear las plantillas.') });
    } finally {
      setCreando(false);
    }
  };

  if (cargando) return null;

  return (
    <div className="mt-8 p-5 lg:p-6 rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/50 to-white">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
            <i className="ri-whatsapp-line text-emerald-600"></i> Plantillas de WhatsApp en Meta
          </h3>
          <p className="text-sm text-gray-600 mt-1 max-w-2xl">
            Son los mensajes que ClinicNova puede enviar aunque el paciente no os haya escrito en las últimas 24 horas. Meta tiene que aprobarlas antes de usarlas.
          </p>
        </div>
        {faltan.length > 0 && (
          <button
            type="button"
            onClick={crear}
            disabled={creando}
            className="shrink-0 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm disabled:opacity-60 cursor-pointer flex items-center gap-2"
          >
            {creando ? <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span> : <i className="ri-add-line"></i>}
            {creando ? 'Creando en Meta…' : `Crear las ${faltan.length} que faltan`}
          </button>
        )}
      </div>

      {msg && (
        <div className={`mt-4 p-3 rounded-xl text-sm font-medium ${msg.tipo === 'ok' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}`}>
          {msg.texto}
        </div>
      )}

      {plantillas && (
        <ul className="mt-4 divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white overflow-hidden">
          {plantillas.map((p) => {
            const est = ESTADOS[p.estado] || { label: p.estado, cls: 'bg-slate-100 text-slate-700 border-slate-300' };
            return (
              <li key={p.nombre} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-900">{p.descripcion}</p>
                  <p className="text-xs text-gray-500 font-mono truncate">{p.nombreEnMeta || p.nombre}</p>
                  {p.motivoRechazo && <p className="text-xs text-rose-700 mt-0.5">Motivo de Meta: {p.motivoRechazo}</p>}
                  {p.estado === 'FALTA' && !p.sePuedeCrear && (
                    <p className="text-xs text-gray-500 mt-0.5">Lleva formulario de WhatsApp: se crea al conectar la clínica.</p>
                  )}
                </div>
                <span className={`self-start sm:self-center shrink-0 px-2.5 py-1 rounded-full text-xs font-bold border ${est.cls}`}>{est.label}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
