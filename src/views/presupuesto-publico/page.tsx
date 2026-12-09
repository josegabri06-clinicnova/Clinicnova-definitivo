import { useEffect, useState } from 'react';
import { errorMessage } from '@/utils/errors';
import { useParams, useSearchParams } from 'react-router-dom';
import { useNoIndex } from '@/hooks/useNoIndex';

interface Linea { concepto: string; cantidad: number; precio_unitario: number; descuento_pct?: number }
interface PresupuestoPublico {
  numero: string | null;
  titulo: string;
  paciente_nombre: string;
  doctor_nombre: string | null;
  lineas: Linea[];
  subtotal: number;
  descuento_total: number;
  total: number;
  financiacion_texto: string | null;
  notas_paciente: string | null;
  estado: 'enviado' | 'visto' | 'aceptado' | 'rechazado' | 'caducado';
  valido_hasta: string | null;
  created_at: string;
  respondido_at: string | null;
}
interface Clinica { nombre: string; direccion: string | null; ciudad: string | null; whatsapp: string | null }

const euros = (n: number) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(Number(n) || 0);
const fechaLarga = (d?: string | null) => (d ? new Date(d).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const lineaTotal = (l: Linea) => l.cantidad * l.precio_unitario * (1 - (l.descuento_pct || 0) / 100);

export default function PresupuestoPublicoPage() {
  useNoIndex();
  const { token = '' } = useParams();
  const [searchParams] = useSearchParams();
  const vistaPrevia = searchParams.get('vista_previa') === '1';
  const [p, setP] = useState<PresupuestoPublico | null>(null);
  const [clinica, setClinica] = useState<Clinica | null>(null);
  const [reservarUrl, setReservarUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modo, setModo] = useState<'ver' | 'aceptar' | 'rechazar'>('ver');
  const [nombre, setNombre] = useState('');
  const [conformidad, setConformidad] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`/api/presupuestos/publico/${encodeURIComponent(token)}${vistaPrevia ? '?vista_previa=1' : ''}`, { cache: 'no-store' });
        const json = await res.json();
        if (!json.success) throw new Error(json.error || 'Presupuesto no disponible');
        setP(json.presupuesto);
        setReservarUrl(json.reservar_url || null);
        setClinica(json.clinica);
      } catch (e) {
        setError(errorMessage(e));
      }
    })();
  }, [token, vistaPrevia]);

  const responder = async (accion: 'aceptar' | 'rechazar') => {
    setFormError(null);
    if (vistaPrevia) { setFormError('Estás en vista previa de la clínica: el paciente es quien debe responder.'); return; }
    setEnviando(true);
    try {
      const res = await fetch(`/api/presupuestos/publico/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(accion === 'aceptar' ? { accion, nombre, conformidad } : { accion, motivo }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setP((prev) => (prev ? { ...prev, estado: json.estado, respondido_at: new Date().toISOString() } : prev));
      setReservarUrl(json.reservar_url || null);
      setModo('ver');
    } catch (e) {
      setFormError(errorMessage(e, 'No se pudo enviar tu respuesta.'));
    } finally {
      setEnviando(false);
    }
  };

  const whatsappUrl = clinica?.whatsapp
    ? `https://wa.me/${clinica.whatsapp}?text=${encodeURIComponent(`Hola, tengo una duda sobre mi presupuesto ${p?.numero || ''}`)}`
    : null;

  if (error) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-sm text-center bg-white rounded-2xl border border-slate-200 p-8 shadow-sm">
          <div className="w-14 h-14 mx-auto rounded-full bg-slate-100 flex items-center justify-center mb-4"><i className="ri-file-forbid-line text-2xl text-slate-500"></i></div>
          <h1 className="text-lg font-bold text-slate-900">Presupuesto no disponible</h1>
          <p className="text-sm text-slate-600 mt-2">{error} Si crees que es un error, escribe a tu clínica por WhatsApp.</p>
        </div>
      </div>
    );
  }

  if (!p || !clinica) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-slate-300 border-t-slate-900 rounded-full animate-spin"></div>
      </div>
    );
  }

  const pendiente = p.estado === 'enviado' || p.estado === 'visto';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {vistaPrevia && <div className="bg-amber-100 text-amber-900 text-xs font-semibold text-center py-2">Vista previa de la clínica · abrirlo así no lo marca como visto</div>}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-xl mx-auto px-5 py-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Presupuesto {p.numero}</div>
          <h1 className="text-lg font-bold">{clinica.nombre}</h1>
          {(clinica.direccion || clinica.ciudad) && <p className="text-xs text-slate-500">{[clinica.direccion, clinica.ciudad].filter(Boolean).join(', ')}</p>}
        </div>
      </header>

      <main className="max-w-xl mx-auto px-5 py-6 space-y-5 pb-40">
        <section>
          <p className="text-sm text-slate-600">Hola, <b className="text-slate-900">{p.paciente_nombre.split(' ')[0]}</b> 👋</p>
          <h2 className="text-2xl font-extrabold tracking-tight mt-1">{p.titulo}</h2>
          <p className="text-sm text-slate-500 mt-1">{p.doctor_nombre ? `${p.doctor_nombre} · ` : ''}Emitido el {fechaLarga(p.created_at)}{p.valido_hasta ? ` · válido hasta el ${fechaLarga(p.valido_hasta)}` : ''}</p>
        </section>

        {p.estado === 'aceptado' && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5">
            <div className="flex items-center gap-2 font-bold text-emerald-800"><i className="ri-checkbox-circle-fill text-xl"></i> Presupuesto aceptado</div>
            <p className="text-sm text-emerald-800 mt-1">¡Gracias! La clínica ya lo sabe. Ahora solo falta elegir el día de tu primera sesión (también te lo hemos enviado por WhatsApp).</p>
            {reservarUrl && (
              <a href={reservarUrl} className="mt-4 flex items-center justify-center gap-2 w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm">
                <i className="ri-calendar-check-line text-lg"></i> Reservar mi primera sesión
              </a>
            )}
          </div>
        )}
        {p.estado === 'rechazado' && (
          <div className="rounded-2xl bg-slate-100 border border-slate-200 p-5 text-sm text-slate-700">Has indicado que no quieres seguir con este presupuesto. Si cambias de opinión o tienes dudas, escríbenos cuando quieras.</div>
        )}
        {p.estado === 'caducado' && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-5 text-sm text-amber-900">Este presupuesto ha caducado. Escríbenos y te enviamos uno actualizado.</div>
        )}

        <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
          {p.lineas.map((l, i) => (
            <div key={i} className="flex justify-between gap-4 px-5 py-3.5 border-b border-slate-100 text-sm">
              <div>
                <div className="font-medium text-slate-800">{l.concepto}</div>
                {(l.cantidad > 1 || l.descuento_pct) ? (
                  <div className="text-xs text-slate-500">{l.cantidad > 1 ? `${l.cantidad} × ${euros(l.precio_unitario)}` : ''}{l.descuento_pct ? ` · ${l.descuento_pct}% de descuento` : ''}</div>
                ) : null}
              </div>
              <div className="font-semibold whitespace-nowrap">{euros(lineaTotal(l))}</div>
            </div>
          ))}
          {p.descuento_total > 0 && (
            <div className="flex justify-between px-5 py-2.5 text-sm text-emerald-700 border-b border-slate-100"><span>Ahorro aplicado</span><span>−{euros(p.descuento_total)}</span></div>
          )}
          <div className="flex justify-between items-baseline px-5 py-4 bg-slate-50">
            <span className="font-semibold">Total</span>
            <span className="text-2xl font-extrabold">{euros(p.total)}</span>
          </div>
        </section>

        {p.financiacion_texto && (
          <div className="rounded-2xl bg-sky-50 border border-sky-200 p-4 text-sm text-sky-900 flex gap-3"><i className="ri-bank-card-line text-xl"></i><div><b>Financiación disponible</b><br />{p.financiacion_texto}</div></div>
        )}
        {p.notas_paciente && <div className="rounded-2xl bg-white border border-slate-200 p-4 text-sm text-slate-700 whitespace-pre-line">{p.notas_paciente}</div>}

        {whatsappUrl && (
          <a href={whatsappUrl} className="flex items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white py-3 text-sm font-semibold text-slate-700">
            <i className="ri-whatsapp-line text-lg text-emerald-600"></i> ¿Tienes dudas? Escríbenos por WhatsApp
          </a>
        )}

        {modo === 'aceptar' && pendiente && (
          <section className="bg-white rounded-2xl border-2 border-slate-900 p-5 space-y-3">
            <h3 className="font-bold">Aceptar el presupuesto</h3>
            <label className="block text-xs font-semibold text-slate-600">Escribe tu nombre y apellidos</label>
            <input value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" className="w-full px-4 py-3 rounded-xl border border-slate-300 text-base" placeholder="Nombre y apellidos" />
            <label className="flex gap-3 items-start text-sm text-slate-700">
              <input type="checkbox" checked={conformidad} onChange={(e) => setConformidad(e.target.checked)} className="mt-1 w-5 h-5" />
              <span>He leído el presupuesto de <b>{euros(p.total)}</b> y lo acepto. Entiendo que el plan puede ajustarse tras la valoración clínica, siempre informándome antes.</span>
            </label>
            {formError && <p className="text-sm text-rose-600">{formError}</p>}
            <div className="flex gap-2">
              <button onClick={() => setModo('ver')} className="flex-1 py-3 rounded-xl border border-slate-300 font-semibold text-sm">Volver</button>
              <button disabled={enviando} onClick={() => responder('aceptar')} className="flex-[2] py-3 rounded-xl bg-slate-900 text-white font-bold text-sm disabled:opacity-50">{enviando ? 'Enviando...' : 'Confirmar aceptación'}</button>
            </div>
            <p className="text-[11px] text-slate-500">Se guardará tu nombre, la fecha, la hora y la dirección IP como prueba de tu aceptación.</p>
          </section>
        )}

        {modo === 'rechazar' && pendiente && (
          <section className="bg-white rounded-2xl border border-slate-300 p-5 space-y-3">
            <h3 className="font-bold">¿Nos cuentas por qué? (opcional)</h3>
            <div className="flex flex-wrap gap-2">
              {['El precio', 'Quiero pensarlo más', 'Prefiero otra clínica', 'Ya no lo necesito'].map((m) => (
                <button key={m} onClick={() => setMotivo(m)} className={`px-3 py-2 rounded-full text-sm border ${motivo === m ? 'bg-slate-900 text-white border-slate-900' : 'border-slate-300'}`}>{m}</button>
              ))}
            </div>
            <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} className="w-full px-4 py-3 rounded-xl border border-slate-300 text-sm" placeholder="Escribe aquí si quieres..." />
            {formError && <p className="text-sm text-rose-600">{formError}</p>}
            <div className="flex gap-2">
              <button onClick={() => setModo('ver')} className="flex-1 py-3 rounded-xl border border-slate-300 font-semibold text-sm">Volver</button>
              <button disabled={enviando} onClick={() => responder('rechazar')} className="flex-[2] py-3 rounded-xl bg-slate-700 text-white font-bold text-sm disabled:opacity-50">{enviando ? 'Enviando...' : 'No quiero seguir'}</button>
            </div>
          </section>
        )}
      </main>

      {pendiente && modo === 'ver' && (
        <div className="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur border-t border-slate-200 p-4">
          <div className="max-w-xl mx-auto flex gap-2">
            <button onClick={() => setModo('rechazar')} className="flex-1 py-3.5 rounded-xl border border-slate-300 font-semibold text-sm text-slate-700">No me interesa</button>
            <button onClick={() => setModo('aceptar')} className="flex-[2] py-3.5 rounded-xl bg-slate-900 text-white font-bold text-sm">Aceptar presupuesto</button>
          </div>
        </div>
      )}
    </div>
  );
}
