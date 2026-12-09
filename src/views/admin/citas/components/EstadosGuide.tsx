import { ESTADOS_CITA, AVISOS_ASISTENCIA } from '@/lib/estados-cita';

/** Guía en lenguaje sencillo: qué significa cada estado de una cita y cómo avanza. */
export default function EstadosGuide({ onClose }: { onClose: () => void }) {
  const pasos = [
    {
      icon: 'ri-calendar-check-line',
      titulo: 'Se reserva la cita',
      texto: 'Si la reserva el paciente por WhatsApp o en el portal, queda «Confirmada». Si la crea la clínica, puede ponerla «Confirmada» o «Pendiente» (y entonces se le pide confirmación por WhatsApp).',
    },
    {
      icon: 'ri-whatsapp-line',
      titulo: 'El día antes: recordatorio por WhatsApp',
      texto: 'Sobre las 9:00 del día anterior se envía el recordatorio con botón para confirmar. Si la cita se reserva para hoy o mañana, el propio mensaje de la reserva hace de recordatorio y no se manda otro. Si el paciente confirma, verás «Asistencia confirmada»; si dice que no podrá ir, la cita pasa a «Cancelada» y el hueco se ofrece a otro paciente; si no responde, verás «Asistencia sin confirmar».',
    },
    {
      icon: 'ri-hospital-line',
      titulo: 'El día de la cita',
      texto: 'Si el paciente no aparece, márcala como «No vino». Si no se marca nada, 30 minutos después de la hora pasa sola a «Completada».',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="guia-estados-titulo"
        className="bg-white w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-white border-b border-gray-100 px-5 py-4 flex items-center justify-between z-10">
          <div>
            <h2 id="guia-estados-titulo" className="text-lg font-bold text-gray-900">¿Qué significa cada estado?</h2>
            <p className="text-xs text-gray-500">Así avanza una cita en ClinicNova</p>
          </div>
          <button onClick={onClose} className="w-10 h-10 rounded-xl hover:bg-gray-100 flex items-center justify-center cursor-pointer" aria-label="Cerrar">
            <i className="ri-close-line text-xl"></i>
          </button>
        </div>

        <div className="p-5 space-y-6">
          <ol className="space-y-3">
            {pasos.map((p, i) => (
              <li key={p.titulo} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <span className="w-9 h-9 rounded-full bg-sky-50 text-sky-600 border border-sky-200 flex items-center justify-center flex-shrink-0">
                    <i className={`${p.icon} text-lg`}></i>
                  </span>
                  {i < pasos.length - 1 && <span className="w-px flex-1 bg-sky-100 mt-1"></span>}
                </div>
                <div className="pb-1">
                  <p className="text-sm font-bold text-gray-900">{i + 1}. {p.titulo}</p>
                  <p className="text-sm text-gray-600 leading-relaxed mt-0.5">{p.texto}</p>
                </div>
              </li>
            ))}
          </ol>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">Los 5 estados</h3>
            <div className="space-y-2">
              {ESTADOS_CITA.map((e) => (
                <div key={e.value} className="p-3.5 rounded-xl border border-gray-200">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 ${e.color}`}>
                      <span className={`w-2 h-2 rounded-full ${e.dotColor}`}></span>
                      {e.label}
                    </span>
                    <span className="text-[11px] text-gray-500"><i className="ri-user-settings-line"></i> {e.quien}</span>
                  </div>
                  <p className="text-sm text-gray-700 mt-2 leading-relaxed">{e.descripcion}</p>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">Avisos de asistencia (próximas 48 h)</h3>
            <p className="text-xs text-gray-500 mb-2">No son estados: son una señal extra sobre si el paciente ha dicho que vendrá.</p>
            <div className="grid sm:grid-cols-2 gap-2">
              <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50/50">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700"><i className="ri-alarm-warning-line"></i>{AVISOS_ASISTENCIA.sinConfirmar.label}</span>
                <p className="text-sm text-gray-700 mt-1.5 leading-relaxed">{AVISOS_ASISTENCIA.sinConfirmar.descripcion}</p>
              </div>
              <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/50">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700"><i className="ri-whatsapp-line"></i>{AVISOS_ASISTENCIA.confirmada.label}</span>
                <p className="text-sm text-gray-700 mt-1.5 leading-relaxed">{AVISOS_ASISTENCIA.confirmada.descripcion}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="sticky bottom-0 bg-white border-t border-gray-100 p-4">
          <button onClick={onClose} className="w-full py-3 rounded-xl bg-gray-900 text-white font-bold text-sm cursor-pointer">Entendido</button>
        </div>
      </div>
    </div>
  );
}
