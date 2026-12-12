import { useState } from 'react';
import { apiFetch } from '@/utils/api-client';

type Informe = { disponible: boolean; detalle: string; plantilla?: string; error?: string; enviado?: boolean };

export default function RevisionAdelanto({ origen, destino, informar }: {
  origen: number; destino: number; informar: (texto: string, enviado: boolean) => void;
}) {
  const [informe, setInforme] = useState<Informe | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function consultar(enviar: boolean) {
    if (ocupado) return;
    if (enviar && !window.confirm(`¿Enviar por WhatsApp solo a la cita #${destino} la oferta del hueco #${origen}? Meta puede cobrar por el mensaje. La cita se moverá solo si el paciente acepta y sigue libre.`)) return;
    setOcupado(true);
    try {
      const base = '/api/citas/adelantos';
      const res = enviar ? await apiFetch(base, {
        method: 'POST', body: JSON.stringify({ origen, destino, confirmar: true }),
      }) : await apiFetch(base + '?origen=' + origen + '&destino=' + destino, { cache: 'no-store' });
      const datos: Informe = await res.json();
      const resultado = res.ok ? datos : { disponible: false, detalle: datos.error || 'No se pudo completar la comprobación.' };
      setInforme(resultado);
      if (enviar) informar(resultado.detalle, !!datos.enviado);
    } catch {
      const detalle = enviar ? 'Resultado incierto. Actualiza la agenda antes de volver a intentarlo.' : 'No se pudo conectar con ClinicNova.';
      setInforme({ disponible: false, detalle });
      if (enviar) informar(detalle, false);
    } finally { setOcupado(false); }
  }

  return <div className="mt-1 text-sm">
    <div className="flex flex-wrap items-center gap-2">
      <span>Oferta para la cita <b>#{destino}</b></span>
      <button type="button" disabled={ocupado} onClick={() => consultar(false)}
        className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-800 disabled:opacity-60">
        {ocupado ? 'Procesando…' : 'Verificar sin enviar'}
      </button>
      {informe?.disponible && <button type="button" disabled={ocupado} onClick={() => consultar(true)}
        className="rounded-lg bg-teal-700 px-3 py-2 font-semibold text-white disabled:opacity-60">
        Enviar oferta a #{destino}
      </button>}
    </div>
    {informe && <div role="status" className="mt-2 space-y-1 text-slate-700">
      <p>{informe.detalle}</p>
      {informe.plantilla && <p><b>Plantilla de Meta</b> · {informe.plantilla}</p>}
    </div>}
  </div>;
}
