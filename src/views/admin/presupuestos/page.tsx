import { useCallback, useEffect, useMemo, useState } from 'react';
import { errorMessage } from '@/utils/errors';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../../../lib/supabase';
import { apiFetch } from '@/utils/api-client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { getViewCache, setViewCache } from '@/utils/view-cache';
import { obtenerPerfilClinica } from '@/lib/especialidades-clinica';

type Estado = 'borrador' | 'enviado' | 'visto' | 'aceptado' | 'rechazado' | 'caducado';

interface Linea {
  concepto: string;
  cantidad: number;
  precio_unitario: number;
  descuento_pct?: number;
}

interface Presupuesto {
  id: number;
  numero: string | null;
  id_cliente: number | null;
  paciente_nombre: string;
  paciente_telefono: string;
  doctor_nombre: string | null;
  titulo: string;
  lineas: Linea[];
  subtotal: number;
  descuento_total: number;
  total: number;
  financiacion_texto: string | null;
  notas_paciente: string | null;
  notas_internas: string | null;
  estado: Estado;
  token: string;
  valido_hasta: string | null;
  enviado_at: string | null;
  visto_at: string | null;
  respondido_at: string | null;
  aceptacion_nombre: string | null;
  motivo_rechazo: string | null;
  recordatorios_enviados: number;
  proximo_recordatorio_at: string | null;
  creado_por: string | null;
  created_at: string;
}

interface Kpis {
  pendientes: number;
  importe_pendiente: number;
  aceptados: number;
  importe_aceptado: number;
  tasa_aceptacion: number | null;
}

interface PacienteLite { id_cliente: number; nombre: string; telefono: string }

const ESTADOS: Record<Estado, { label: string; cls: string; icon: string }> = {
  borrador: { label: 'Borrador', cls: 'bg-gray-100 text-gray-700 border-gray-200', icon: 'ri-draft-line' },
  enviado: { label: 'Enviado', cls: 'bg-sky-50 text-sky-700 border-sky-200', icon: 'ri-send-plane-line' },
  visto: { label: 'Visto', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200', icon: 'ri-eye-line' },
  aceptado: { label: 'Aceptado', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: 'ri-checkbox-circle-line' },
  rechazado: { label: 'Rechazado', cls: 'bg-rose-50 text-rose-700 border-rose-200', icon: 'ri-close-circle-line' },
  caducado: { label: 'Caducado', cls: 'bg-amber-50 text-amber-700 border-amber-200', icon: 'ri-time-line' },
};

const FILTROS: Array<{ key: string; label: string; match: (e: Estado) => boolean }> = [
  { key: 'pendientes', label: 'Pendientes', match: (e) => e === 'enviado' || e === 'visto' },
  { key: 'aceptados', label: 'Aceptados', match: (e) => e === 'aceptado' },
  { key: 'perdidos', label: 'Rechazados / caducados', match: (e) => e === 'rechazado' || e === 'caducado' },
  { key: 'borradores', label: 'Borradores', match: (e) => e === 'borrador' },
  { key: 'todos', label: 'Todos', match: () => true },
];

const SUGERENCIAS = [
  'Primera visita y diagnóstico', 'Radiografía panorámica', 'Limpieza dental / Higiene', 'Empaste / Obturación',
  'Endodoncia unirradicular', 'Endodoncia multirradicular', 'Implante dental (cirugía)', 'Corona sobre implante',
  'Corona de zirconio', 'Extracción simple', 'Extracción muela del juicio', 'Ortodoncia invisible (tratamiento completo)',
  'Ortodoncia brackets', 'Blanqueamiento dental', 'Carilla de porcelana', 'Férula de descarga', 'Prótesis removible',
];

const euros = (n: number) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(Number(n) || 0);
const fecha = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const fechaHora = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const lineaTotal = (l: Linea) => l.cantidad * l.precio_unitario * (1 - (l.descuento_pct || 0) / 100);
const enlacePublico = (token: string) => `${window.location.origin}/presupuesto/${token}`;

async function fetchPresupuestos(): Promise<{ presupuestos?: Presupuesto[]; kpis?: Kpis; error?: string }> {
  try {
    const res = await apiFetch('/api/presupuestos');
    const json = await res.json();
    if (!json.success) return { error: json.error || 'Error al cargar presupuestos' };
    return { presupuestos: json.presupuestos, kpis: json.kpis };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

const lineaVacia = (): Linea => ({ concepto: '', cantidad: 1, precio_unitario: 0, descuento_pct: 0 });

export default function PresupuestosPage() {
  const { user: currentUser } = useCurrentUser();
  const clinicId = currentUser.id_clinica ?? null;
  const cached = getViewCache<{ presupuestos: Presupuesto[]; kpis: Kpis | null }>(clinicId, 'presupuestos');

  const [searchParams, setSearchParams] = useSearchParams();
  const [presupuestos, setPresupuestos] = useState<Presupuesto[]>(cached?.presupuestos ?? []);
  const [kpis, setKpis] = useState<Kpis | null>(cached?.kpis ?? null);
  const [loading, setLoading] = useState<boolean>(!cached);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState('pendientes');
  const [busqueda, setBusqueda] = useState('');
  const [toast, setToast] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  const [detalle, setDetalle] = useState<Presupuesto | null>(null);
  // Se abre directamente si se llega desde la Ficha 360° (?nuevo=1&paciente=...)
  const [formOpen, setFormOpen] = useState(() => searchParams.get('nuevo') === '1');
  const [accionEnCurso, setAccionEnCurso] = useState<number | null>(null);

  const notificar = (tipo: 'ok' | 'error', texto: string) => {
    setToast({ tipo, texto });
    window.setTimeout(() => setToast(null), 5000);
  };

  const aplicarCarga = useCallback((res: { presupuestos?: Presupuesto[]; kpis?: Kpis; error?: string }) => {
    if (res.error) setError(res.error);
    else {
      setError(null);
      const nextList = res.presupuestos || [];
      const nextKpis = res.kpis || null;
      setPresupuestos(nextList);
      setKpis(nextKpis);
      if (clinicId) {
        setViewCache(clinicId, 'presupuestos', { presupuestos: nextList, kpis: nextKpis });
      }
    }
    setLoading(false);
  }, [clinicId]);

  const cargar = useCallback(() => fetchPresupuestos().then(aplicarCarga), [aplicarCarga]);

  useEffect(() => {
    let activo = true;
    fetchPresupuestos().then((r) => { if (activo) aplicarCarga(r); });
    return () => { activo = false; };
  }, [aplicarCarga]);

  const filtrados = useMemo(() => {
    const f = FILTROS.find((x) => x.key === filtro) || FILTROS[0];
    const q = busqueda.trim().toLowerCase();
    return presupuestos.filter((p) =>
      f.match(p.estado) &&
      (!q || p.paciente_nombre.toLowerCase().includes(q) || p.paciente_telefono.includes(q) || (p.numero || '').toLowerCase().includes(q) || p.titulo.toLowerCase().includes(q))
    );
  }, [presupuestos, filtro, busqueda]);

  const reemplazar = (p: Presupuesto) => {
    setPresupuestos((prev) => prev.map((x) => (x.id === p.id ? p : x)));
    if (detalle?.id === p.id) setDetalle(p);
  };

  const enviar = async (p: Presupuesto) => {
    setAccionEnCurso(p.id);
    try {
      const res = await apiFetch(`/api/presupuestos/${p.id}/enviar`, { method: 'POST' });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      reemplazar(json.presupuesto);
      notificar('ok', p.estado === 'borrador' ? 'Presupuesto enviado por WhatsApp.' : 'Recordatorio enviado por WhatsApp.');
      cargar();
    } catch (e) {
      notificar('error', errorMessage(e, 'No se pudo enviar.'));
    } finally {
      setAccionEnCurso(null);
    }
  };

  const cambiarEstado = async (p: Presupuesto, estado: 'aceptado' | 'rechazado' | 'caducado') => {
    const textos = { aceptado: '¿Marcar como ACEPTADO (por ejemplo, lo firmó en consulta)?', rechazado: '¿Marcar como RECHAZADO?', caducado: '¿Marcar como CADUCADO?' };
    if (!window.confirm(textos[estado])) return;
    let motivo: string | null = null;
    if (estado === 'rechazado') motivo = window.prompt('Motivo (opcional): precio, segunda opinión, no lo necesita...') || null;
    setAccionEnCurso(p.id);
    try {
      const res = await apiFetch(`/api/presupuestos/${p.id}`, { method: 'PATCH', body: JSON.stringify({ estado, motivo_rechazo: motivo }) });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      reemplazar(json.presupuesto);
      cargar();
    } catch (e) {
      notificar('error', errorMessage(e));
    } finally {
      setAccionEnCurso(null);
    }
  };

  const pausar = async (p: Presupuesto) => {
    const res = await apiFetch(`/api/presupuestos/${p.id}`, { method: 'PATCH', body: JSON.stringify({ pausar_recordatorios: true }) });
    const json = await res.json();
    if (json.success) { reemplazar(json.presupuesto); notificar('ok', 'Recordatorios automáticos detenidos.'); }
    else notificar('error', json.error);
  };

  const borrar = async (p: Presupuesto) => {
    if (!window.confirm(`¿Borrar el borrador ${p.numero}?`)) return;
    const res = await apiFetch(`/api/presupuestos/${p.id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.success) { setPresupuestos((prev) => prev.filter((x) => x.id !== p.id)); setDetalle(null); cargar(); }
    else notificar('error', json.error);
  };

  const copiarEnlace = async (p: Presupuesto) => {
    try {
      await navigator.clipboard.writeText(enlacePublico(p.token));
      notificar('ok', 'Enlace copiado. Puedes pegarlo en WhatsApp o email.');
    } catch {
      window.prompt('Copia el enlace:', enlacePublico(p.token));
    }
  };

  const cerrarForm = (creado?: Presupuesto) => {
    setFormOpen(false);
    if (searchParams.get('nuevo')) {
      searchParams.delete('nuevo'); searchParams.delete('paciente'); searchParams.delete('nombre'); searchParams.delete('telefono');
      setSearchParams(searchParams, { replace: true });
    }
    if (creado) {
      setPresupuestos((prev) => [creado, ...prev]);
      setFiltro(creado.estado === 'borrador' ? 'borradores' : 'pendientes');
      cargar();
    }
  };

  if (loading) {
    return (
      <div className="space-y-3 animate-pulse max-w-[1600px] mx-auto">
        <div className="h-9 w-48 bg-slate-200/80 rounded-xl" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="h-24 bg-white rounded-2xl border border-gray-200/80" />
          <div className="h-24 bg-white rounded-2xl border border-gray-200/80" />
          <div className="h-24 bg-white rounded-2xl border border-gray-200/80" />
          <div className="h-24 bg-white rounded-2xl border border-gray-200/80" />
        </div>
        <div className="h-72 bg-white rounded-2xl border border-gray-200/80" />
      </div>
    );
  }

  return (
    <div className="space-y-3.5 sm:space-y-6 max-w-[1600px] mx-auto">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900">Presupuestos</h1>
          <p className="text-xs sm:text-sm text-gray-500 hidden sm:block mt-0.5">
            Envía planes por WhatsApp con firma desde el móvil y recordatorios automáticos a los 3, 7 y 15 días.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setFormOpen(true)}
          className="h-10 sm:h-11 px-3.5 sm:px-5 bg-sky-600 text-white rounded-xl hover:bg-sky-700 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer font-semibold text-sm flex-shrink-0 shadow-2xs"
        >
          <i className="ri-add-line text-lg"></i>
          <span>Nuevo</span>
          <span className="hidden sm:inline">presupuesto</span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl border border-rose-200 bg-rose-50 text-rose-800 text-sm">
          <b>No se pudieron cargar los presupuestos:</b> {error}
          <div className="text-xs mt-1 text-rose-700">Si es la primera vez, comprueba que se ha ejecutado la migración <code>supabase/migrations/20261208_presupuestos_seguridad_ia.sql</code>.</div>
        </div>
      )}

      {kpis && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          <Kpi icon="ri-hourglass-2-line" color="text-sky-600 bg-sky-50" label="Pendientes" value={String(kpis.pendientes)} sub={`${euros(kpis.importe_pendiente)} en juego`} />
          <Kpi icon="ri-money-euro-circle-line" color="text-emerald-600 bg-emerald-50" label="Aceptado" value={euros(kpis.importe_aceptado)} sub={`${kpis.aceptados} ${kpis.aceptados === 1 ? "presupuesto" : "presupuestos"}`} />
          <Kpi icon="ri-percent-line" color="text-indigo-600 bg-indigo-50" label="Aceptación" value={kpis.tasa_aceptacion == null ? '—' : `${kpis.tasa_aceptacion}%`} sub="Sobre respondidos" />
          <Kpi icon="ri-notification-3-line" color="text-amber-600 bg-amber-50" label="Recordatorios" value="3 · 7 · 15 d" sub="Automáticos WhatsApp" />
        </div>
      )}

      <div className="bg-white rounded-2xl border border-gray-200/90 p-3 sm:p-5">
        <div className="flex flex-col lg:flex-row gap-2.5 lg:items-center mb-3 sm:mb-4">
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {FILTROS.map((f) => {
              const n = presupuestos.filter((p) => f.match(p.estado)).length;
              return (
                <button
                  type="button"
                  key={f.key}
                  onClick={() => setFiltro(f.key)}
                  className={`h-8 sm:h-9 px-3 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    filtro === f.key ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {f.label} <span className="opacity-70">({n})</span>
                </button>
              );
            })}
          </div>
          <div className="flex-1 relative lg:max-w-sm lg:ml-auto">
            <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-base"></i>
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar paciente, teléfono o nº..."
              className="w-full h-10 pl-9 pr-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-sky-500 focus:border-transparent text-sm"
            />
          </div>
        </div>

        {filtrados.length === 0 ? (
          <div className="text-center py-16 text-gray-500">
            <i className="ri-file-list-3-line text-4xl text-gray-300"></i>
            <p className="mt-2 text-sm">No hay presupuestos en esta vista.</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {filtrados.map((p) => {
              const e = ESTADOS[p.estado];
              const pendiente = p.estado === 'enviado' || p.estado === 'visto';
              return (
                <div key={p.id} className="cv-auto py-3.5 flex flex-col lg:flex-row lg:items-center gap-2.5">
                  <button type="button" onClick={() => setDetalle(p)} className="flex-1 min-w-0 text-left cursor-pointer group">
                    <div className="flex items-center justify-between lg:justify-start gap-2 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <span className="font-bold text-gray-900 group-hover:text-sky-600 transition-colors">{p.paciente_nombre}</span>
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${e.cls}`}><i className={`${e.icon} mr-1`}></i>{e.label}</span>
                        <span className="text-xs text-gray-400">{p.numero}</span>
                      </div>
                      <span className="text-base font-bold text-gray-900 lg:hidden">{euros(p.total)}</span>
                    </div>
                    <div className="text-sm text-gray-600 truncate mt-0.5">{p.titulo}{p.doctor_nombre ? ` · ${p.doctor_nombre}` : ''}</div>
                    <div className="text-xs text-gray-500 mt-0.5">
                      {p.estado === 'borrador' && `Creado ${fecha(p.created_at)}`}
                      {pendiente && `Enviado ${fecha(p.enviado_at)} · ${p.visto_at ? `visto ${fechaHora(p.visto_at)}` : 'sin abrir'} · rec. ${p.recordatorios_enviados}/3`}
                      {p.estado === 'aceptado' && `Aceptado ${fechaHora(p.respondido_at)}${p.aceptacion_nombre ? ` por ${p.aceptacion_nombre}` : ''}`}
                      {p.estado === 'rechazado' && `Rechazado ${fecha(p.respondido_at)}${p.motivo_rechazo ? ` · ${p.motivo_rechazo}` : ''}`}
                      {p.estado === 'caducado' && `Caducó el ${fecha(p.valido_hasta)}`}
                    </div>
                  </button>
                  <div className="hidden lg:block text-lg font-bold text-gray-900 lg:w-32 lg:text-right">{euros(p.total)}</div>
                  <div className="flex items-center gap-1.5 flex-wrap lg:w-auto">
                    {(p.estado === 'borrador' || pendiente) && (
                      <button type="button" disabled={accionEnCurso === p.id} onClick={() => enviar(p)} className="h-10 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                        <i className="ri-whatsapp-line text-sm"></i>{accionEnCurso === p.id ? 'Enviando...' : p.estado === 'borrador' ? 'Enviar' : 'Recordar'}
                      </button>
                    )}
                    {p.estado !== 'borrador' && (
                      <button type="button" onClick={() => copiarEnlace(p)} title="Copiar enlace" className="w-10 h-10 rounded-xl border border-gray-200 hover:bg-gray-50 text-gray-600 flex items-center justify-center cursor-pointer"><i className="ri-link"></i></button>
                    )}
                    {pendiente && (
                      <>
                        <button type="button" onClick={() => cambiarEstado(p, 'aceptado')} title="Marcar aceptado" className="w-10 h-10 rounded-xl border border-emerald-200 hover:bg-emerald-50 text-emerald-600 flex items-center justify-center cursor-pointer"><i className="ri-check-line"></i></button>
                        <button type="button" onClick={() => cambiarEstado(p, 'rechazado')} title="Marcar rechazado" className="w-10 h-10 rounded-xl border border-rose-200 hover:bg-rose-50 text-rose-600 flex items-center justify-center cursor-pointer"><i className="ri-close-line"></i></button>
                      </>
                    )}
                    {p.estado === 'borrador' && (
                      <button type="button" onClick={() => borrar(p)} title="Borrar borrador" className="w-10 h-10 rounded-xl border border-gray-200 hover:bg-rose-50 text-gray-500 hover:text-rose-600 flex items-center justify-center cursor-pointer"><i className="ri-delete-bin-line"></i></button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {formOpen && (
        <PresupuestoForm
          prefill={{
            id_cliente: Number(searchParams.get('paciente')) || null,
            nombre: searchParams.get('nombre') || '',
            telefono: searchParams.get('telefono') || '',
          }}
          onClose={cerrarForm}
          onError={(t) => notificar('error', t)}
          onEnviado={(ok, msg) => notificar(ok ? 'ok' : 'error', msg)}
        />
      )}

      {detalle && (
        <DetalleDrawer
          p={detalle}
          onClose={() => setDetalle(null)}
          onEnviar={() => enviar(detalle)}
          onCopiar={() => copiarEnlace(detalle)}
          onEstado={(e) => cambiarEstado(detalle, e)}
          onPausar={() => pausar(detalle)}
          onGuardado={reemplazar}
        />
      )}

      {toast && (
        <div className={`fixed bottom-24 lg:bottom-6 right-4 left-4 sm:left-auto sm:max-w-md z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium ${toast.tipo === 'ok' ? 'bg-gray-900 text-white' : 'bg-rose-600 text-white'}`}>
          {toast.texto}
        </div>
      )}
    </div>
  );
}

function Kpi({ icon, color, label, value, sub }: { icon: string; color: string; label: string; value: string; sub: string }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-200/80 p-3.5 sm:p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs text-gray-500 font-medium truncate">{label}</div>
          <div className="text-lg sm:text-2xl font-bold text-gray-900 mt-0.5 truncate">{value}</div>
          <div className="text-[11px] sm:text-xs text-gray-400 mt-0.5 truncate">{sub}</div>
        </div>
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${color}`}>
          <i className={`${icon} text-lg`}></i>
        </div>
      </div>
    </div>
  );
}

function PresupuestoForm({ prefill, onClose, onError, onEnviado }: {
  prefill: { id_cliente: number | null; nombre: string; telefono: string };
  onClose: (creado?: Presupuesto) => void;
  onError: (t: string) => void;
  onEnviado: (ok: boolean, msg: string) => void;
}) {
  const [idCliente, setIdCliente] = useState<number | null>(prefill.id_cliente);
  const [nombre, setNombre] = useState(prefill.nombre);
  const [telefono, setTelefono] = useState(prefill.telefono);
  const [doctor, setDoctor] = useState('');
  const [titulo, setTitulo] = useState('Plan de tratamiento');
  const [lineas, setLineas] = useState<Linea[]>([lineaVacia()]);
  const [financiacion, setFinanciacion] = useState('');
  const [notas, setNotas] = useState('');
  const [notasInternas, setNotasInternas] = useState('');
  const [validoDias, setValidoDias] = useState(30);
  const [guardando, setGuardando] = useState(false);
  const [pacientes, setPacientes] = useState<PacienteLite[]>([]);
  const [doctores, setDoctores] = useState<string[]>([]);
  const [sugerencias, setSugerencias] = useState<string[]>(SUGERENCIAS);
  const [busquedaPaciente, setBusquedaPaciente] = useState('');
  const { user, loading: userLoading } = useCurrentUser();
  const clinicId = user.id_clinica;

  useEffect(() => {
    if (userLoading || !clinicId) return;
    (async () => {
      const [{ data: pac }, { data: docs }, { data: cli }] = await Promise.all([
        supabase.from('clientes').select('id_cliente, nombre, telefono').eq('id_clinica', clinicId).order('nombre').limit(2000),
        supabase.from('trabajadores_v2').select('nombre').eq('id_clinica', clinicId).eq('activo', true).order('nombre'),
        supabase.from('clinicas').select('nombre_clinica, descripcion, horario_atencion').eq('id_clinica', clinicId).maybeSingle(),
      ]);
      setPacientes((pac as PacienteLite[]) || []);
      setDoctores(((docs as { nombre: string }[]) || []).map((d) => d.nombre).filter(Boolean));
      const perfil = obtenerPerfilClinica(cli || undefined);
      if (perfil.budgetSuggestions.length > 0) setSugerencias(perfil.budgetSuggestions);
    })();
  }, [userLoading, clinicId]);

  const coincidencias = useMemo(() => {
    const q = busquedaPaciente.trim().toLowerCase();
    if (q.length < 2) return [];
    return pacientes.filter((p) => p.nombre?.toLowerCase().includes(q) || p.telefono?.includes(q)).slice(0, 6);
  }, [busquedaPaciente, pacientes]);

  const subtotal = lineas.reduce((a, l) => a + l.cantidad * l.precio_unitario, 0);
  const total = lineas.reduce((a, l) => a + lineaTotal(l), 0);

  const setLinea = (i: number, patch: Partial<Linea>) => setLineas((prev) => prev.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const guardar = async (enviar: boolean) => {
    if (!nombre.trim() || telefono.replace(/\D/g, '').length < 9) return onError('Indica el nombre y un teléfono válido del paciente.');
    const validas = lineas.filter((l) => l.concepto.trim());
    if (validas.length === 0) return onError('Añade al menos un tratamiento.');
    setGuardando(true);
    try {
      const res = await apiFetch('/api/presupuestos', {
        method: 'POST',
        body: JSON.stringify({
          id_cliente: idCliente, paciente_nombre: nombre, paciente_telefono: telefono, doctor_nombre: doctor || null,
          titulo, lineas: validas, financiacion_texto: financiacion || null, notas_paciente: notas || null,
          notas_internas: notasInternas || null, valido_dias: validoDias, enviar,
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      if (enviar) {
        if (json.envio?.ok) onEnviado(true, 'Presupuesto creado y enviado por WhatsApp.');
        else onEnviado(false, `Guardado como borrador, pero no se pudo enviar: ${json.envio?.error || 'error desconocido'}`);
      }
      onClose(json.presupuesto);
    } catch (e) {
      onError(errorMessage(e, 'No se pudo guardar.'));
    } finally {
      setGuardando(false);
    }
  };

  const input = 'w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-sky-500 focus:border-transparent text-sm';

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center sm:p-4" onClick={() => onClose()}>
      <div className="bg-white w-full sm:max-w-3xl max-h-[95vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-white border-b border-gray-200 px-5 py-4 flex items-center justify-between z-10">
          <h2 className="text-lg font-bold text-gray-900">Nuevo presupuesto</h2>
          <button onClick={() => onClose()} className="w-9 h-9 rounded-lg hover:bg-gray-100 flex items-center justify-center cursor-pointer"><i className="ri-close-line text-xl"></i></button>
        </div>

        <div className="p-5 space-y-5">
          <section>
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">Paciente</h3>
            {!idCliente && (
              <div className="relative mb-3">
                <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"></i>
                <input value={busquedaPaciente} onChange={(e) => setBusquedaPaciente(e.target.value)} placeholder="Buscar un paciente existente..." className={`${input} pl-9`} />
                {coincidencias.length > 0 && (
                  <div className="absolute z-10 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg overflow-hidden">
                    {coincidencias.map((p) => (
                      <button key={p.id_cliente} onClick={() => { setIdCliente(p.id_cliente); setNombre(p.nombre); setTelefono(p.telefono); setBusquedaPaciente(''); }} className="w-full text-left px-3 py-2 hover:bg-sky-50 text-sm cursor-pointer">
                        <b>{p.nombre}</b> <span className="text-gray-500">· {p.telefono}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className="grid sm:grid-cols-2 gap-3">
              <input className={input} placeholder="Nombre y apellidos *" value={nombre} onChange={(e) => { setNombre(e.target.value); setIdCliente(null); }} />
              <input className={input} placeholder="Teléfono (WhatsApp) *" value={telefono} onChange={(e) => { setTelefono(e.target.value); setIdCliente(null); }} />
            </div>
            {idCliente && <p className="text-xs text-emerald-700 mt-1.5"><i className="ri-link-m"></i> Vinculado a la ficha del paciente #{idCliente}</p>}
          </section>

          <section className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-gray-500">Título</label>
              <input className={`${input} mt-1`} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ej.: Implante pieza 36" />
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-gray-500">Doctor/a</label>
              <select className={`${input} mt-1 bg-white`} value={doctor} onChange={(e) => setDoctor(e.target.value)}>
                <option value="">— Sin asignar —</option>
                {doctores.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </section>

          <section>
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">Tratamientos / Bonos</h3>
            <datalist id="sugerencias-tratamientos">{sugerencias.map((s) => <option key={s} value={s} />)}</datalist>
            <div className="space-y-2">
              {lineas.map((l, i) => (
                <div key={i} className="grid grid-cols-12 gap-2 items-center">
                  <input list="sugerencias-tratamientos" className={`${input} col-span-12 sm:col-span-6`} placeholder="Concepto" value={l.concepto} onChange={(e) => setLinea(i, { concepto: e.target.value })} />
                  <input type="number" min={1} className={`${input} col-span-3 sm:col-span-1 px-2`} title="Cantidad" value={l.cantidad} onChange={(e) => setLinea(i, { cantidad: Math.max(1, Number(e.target.value) || 1) })} />
                  <div className="col-span-4 sm:col-span-2 relative">
                    <input type="number" min={0} step="0.01" className={`${input} pr-6`} title="Precio unitario" value={l.precio_unitario || ''} placeholder="Precio" onChange={(e) => setLinea(i, { precio_unitario: Number(e.target.value) || 0 })} />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-sm">€</span>
                  </div>
                  <div className="col-span-3 sm:col-span-2 relative">
                    <input type="number" min={0} max={100} className={`${input} pr-6`} title="Descuento" value={l.descuento_pct || ''} placeholder="Dto." onChange={(e) => setLinea(i, { descuento_pct: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-sm">%</span>
                  </div>
                  <button onClick={() => setLineas((prev) => (prev.length > 1 ? prev.filter((_, j) => j !== i) : [lineaVacia()]))} className="col-span-2 sm:col-span-1 h-10 rounded-lg hover:bg-rose-50 text-gray-400 hover:text-rose-600 cursor-pointer" title="Quitar"><i className="ri-delete-bin-line"></i></button>
                </div>
              ))}
            </div>
            <button onClick={() => setLineas((prev) => [...prev, lineaVacia()])} className="mt-2 text-sm font-semibold text-sky-600 hover:text-sky-700 cursor-pointer"><i className="ri-add-line"></i> Añadir tratamiento</button>
            <div className="mt-4 p-4 rounded-xl bg-gray-50 border border-gray-200 text-sm space-y-1">
              <div className="flex justify-between text-gray-600"><span>Subtotal</span><span>{euros(subtotal)}</span></div>
              {subtotal - total > 0.004 && <div className="flex justify-between text-emerald-700"><span>Descuentos</span><span>−{euros(subtotal - total)}</span></div>}
              <div className="flex justify-between text-base font-bold text-gray-900 pt-1 border-t border-gray-200"><span>Total</span><span>{euros(total)}</span></div>
              <p className="text-xs text-gray-500 pt-1">Los servicios de asistencia sanitaria están exentos de IVA (art. 20.1.3º LIVA). Revisa los conceptos que no lo estén.</p>
            </div>
          </section>

          <section className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-gray-500">Financiación (opcional)</label>
              <input className={`${input} mt-1`} value={financiacion} onChange={(e) => setFinanciacion(e.target.value)} placeholder="Ej.: Hasta 12 meses sin intereses" />
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-gray-500">Validez</label>
              <select className={`${input} mt-1 bg-white`} value={validoDias} onChange={(e) => setValidoDias(Number(e.target.value))}>
                {[15, 30, 60, 90].map((d) => <option key={d} value={d}>{d} días</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-bold uppercase tracking-wider text-gray-500">Nota para el paciente (opcional)</label>
              <textarea className={`${input} mt-1`} rows={2} value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Ej.: Incluye revisiones durante el primer año." />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-bold uppercase tracking-wider text-gray-500">Nota interna (no la ve el paciente)</label>
              <textarea className={`${input} mt-1`} rows={2} value={notasInternas} onChange={(e) => setNotasInternas(e.target.value)} />
            </div>
          </section>
        </div>

        <div className="sticky bottom-0 bg-white border-t border-gray-200 px-5 py-4 flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
          <button disabled={guardando} onClick={() => guardar(false)} className="px-5 py-2.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 font-semibold text-sm cursor-pointer disabled:opacity-50">Guardar borrador</button>
          <button disabled={guardando} onClick={() => guardar(true)} className="px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2">
            <i className="ri-whatsapp-line"></i>{guardando ? 'Guardando...' : 'Guardar y enviar por WhatsApp'}
          </button>
        </div>
      </div>
    </div>
  );
}

function DetalleDrawer({ p, onClose, onEnviar, onCopiar, onEstado, onPausar, onGuardado }: {
  p: Presupuesto;
  onClose: () => void;
  onEnviar: () => void;
  onCopiar: () => void;
  onEstado: (e: 'aceptado' | 'rechazado' | 'caducado') => void;
  onPausar: () => void;
  onGuardado: (p: Presupuesto) => void;
}) {
  const [notas, setNotas] = useState(p.notas_internas || '');
  const [guardando, setGuardando] = useState(false);
  const e = ESTADOS[p.estado];
  const pendiente = p.estado === 'enviado' || p.estado === 'visto';

  const guardarNotas = async () => {
    setGuardando(true);
    const res = await apiFetch(`/api/presupuestos/${p.id}`, { method: 'PATCH', body: JSON.stringify({ notas_internas: notas }) });
    const json = await res.json();
    setGuardando(false);
    if (json.success) onGuardado(json.presupuesto);
  };

  const hitos: Array<[string, string | null, string]> = [
    ['Creado', p.created_at, `por ${p.creado_por || '—'}`],
    ['Enviado por WhatsApp', p.enviado_at, ''],
    ['Abierto por el paciente', p.visto_at, ''],
    ['Respondido', p.respondido_at, p.estado === 'aceptado' ? `Aceptado${p.aceptacion_nombre ? ` · firmado como "${p.aceptacion_nombre}"` : ''}` : p.estado === 'rechazado' ? `Rechazado${p.motivo_rechazo ? ` · ${p.motivo_rechazo}` : ''}` : ''],
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex justify-end" onClick={onClose}>
      <div className="bg-white w-full max-w-lg h-full overflow-y-auto shadow-xl" onClick={(ev) => ev.stopPropagation()}>
        <div className="sticky top-0 bg-white border-b border-gray-200 px-5 py-4 flex items-start justify-between z-10">
          <div>
            <div className="text-xs text-gray-500">{p.numero}</div>
            <h2 className="text-lg font-bold text-gray-900">{p.paciente_nombre}</h2>
            <span className={`inline-block mt-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${e.cls}`}>{e.label}</span>
          </div>
          <button onClick={onClose} className="w-9 h-9 rounded-lg hover:bg-gray-100 flex items-center justify-center cursor-pointer"><i className="ri-close-line text-xl"></i></button>
        </div>
        <div className="p-5 space-y-6">
          <div>
            <div className="font-semibold text-gray-900">{p.titulo}</div>
            <div className="text-sm text-gray-500">{p.doctor_nombre || 'Sin doctor asignado'} · {p.paciente_telefono} · válido hasta {fecha(p.valido_hasta)}</div>
          </div>
          <div className="rounded-xl border border-gray-200 overflow-hidden text-sm">
            {p.lineas.map((l, i) => (
              <div key={i} className="flex justify-between gap-3 px-4 py-2.5 border-b border-gray-100">
                <span className="text-gray-700">{l.cantidad > 1 ? `${l.cantidad} × ` : ''}{l.concepto}{l.descuento_pct ? <span className="text-emerald-600"> (−{l.descuento_pct}%)</span> : null}</span>
                <span className="font-medium text-gray-900 whitespace-nowrap">{euros(lineaTotal(l))}</span>
              </div>
            ))}
            <div className="flex justify-between px-4 py-3 bg-gray-50 font-bold text-gray-900"><span>Total</span><span>{euros(p.total)}</span></div>
          </div>
          {p.financiacion_texto && <p className="text-sm text-gray-600"><i className="ri-bank-card-line text-sky-600"></i> {p.financiacion_texto}</p>}

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">Seguimiento</h3>
            <ol className="space-y-2.5">
              {hitos.map(([t, d, extra]) => (
                <li key={t} className={`flex gap-3 text-sm ${d ? 'text-gray-800' : 'text-gray-400'}`}>
                  <i className={`${d ? 'ri-checkbox-circle-fill text-emerald-500' : 'ri-checkbox-blank-circle-line'} text-base`}></i>
                  <div><b className="font-semibold">{t}</b> {d ? `· ${fechaHora(d)}` : ''}{extra && <div className="text-xs text-gray-500">{extra}</div>}</div>
                </li>
              ))}
              <li className="flex gap-3 text-sm text-gray-700">
                <i className="ri-notification-3-line text-base text-amber-500"></i>
                <div><b className="font-semibold">Recordatorios enviados:</b> {p.recordatorios_enviados}/3{p.proximo_recordatorio_at ? ` · próximo ${fechaHora(p.proximo_recordatorio_at)}` : pendiente ? ' · no quedan más automáticos' : ''}</div>
              </li>
            </ol>
          </div>

          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-gray-500">Nota interna</label>
            <textarea rows={3} value={notas} onChange={(ev) => setNotas(ev.target.value)} className="w-full mt-1 px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-sky-500 text-sm" placeholder="Ej.: Llamar el lunes, duda con la financiación." />
            {notas !== (p.notas_internas || '') && (
              <button onClick={guardarNotas} disabled={guardando} className="mt-2 px-4 py-2 rounded-lg bg-gray-900 text-white text-xs font-bold cursor-pointer disabled:opacity-50">{guardando ? 'Guardando...' : 'Guardar nota'}</button>
            )}
          </div>

          <div className="flex flex-wrap gap-2 pt-2 border-t border-gray-100">
            {(p.estado === 'borrador' || pendiente) && <button onClick={onEnviar} className="px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-bold cursor-pointer"><i className="ri-whatsapp-line"></i> {p.estado === 'borrador' ? 'Enviar por WhatsApp' : 'Enviar recordatorio ahora'}</button>}
            {p.estado !== 'borrador' && <button onClick={onCopiar} className="px-4 py-2.5 rounded-lg border border-gray-300 text-sm font-semibold cursor-pointer"><i className="ri-link"></i> Copiar enlace</button>}
            {p.estado !== 'borrador' && <a href={`/presupuesto/${p.token}?vista_previa=1`} target="_blank" rel="noreferrer" className="px-4 py-2.5 rounded-lg border border-gray-300 text-sm font-semibold"><i className="ri-external-link-line"></i> Ver como paciente</a>}
            {pendiente && <button onClick={() => onEstado('aceptado')} className="px-4 py-2.5 rounded-lg border border-emerald-300 text-emerald-700 text-sm font-semibold cursor-pointer">Marcar aceptado</button>}
            {pendiente && <button onClick={() => onEstado('rechazado')} className="px-4 py-2.5 rounded-lg border border-rose-300 text-rose-700 text-sm font-semibold cursor-pointer">Marcar rechazado</button>}
            {pendiente && p.proximo_recordatorio_at && <button onClick={onPausar} className="px-4 py-2.5 rounded-lg border border-gray-300 text-gray-600 text-sm font-semibold cursor-pointer">Detener recordatorios</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
