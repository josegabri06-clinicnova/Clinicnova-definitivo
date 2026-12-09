import { useEffect, useMemo, useState } from 'react';
import { errorMessage } from '@/utils/errors';
import { apiFetch } from '@/utils/api-client';

interface Registro {
  id: number;
  user_email: string | null;
  perfil: string | null;
  accion: string;
  entidad: string | null;
  entidad_id: string | null;
  detalle: Record<string, unknown> | null;
  ip: string | null;
  created_at: string;
}

const ACCIONES: Record<string, { label: string; icon: string; color: string }> = {
  ver_ficha_paciente: { label: 'Abrió la ficha 360° del paciente', icon: 'ri-user-heart-line', color: 'text-teal-600 bg-teal-50' },
  ver_historial_clinico: { label: 'Consultó el historial clínico', icon: 'ri-file-list-3-line', color: 'text-sky-600 bg-sky-50' },
  ver_documento_paciente: { label: 'Abrió un documento del paciente', icon: 'ri-file-text-line', color: 'text-sky-600 bg-sky-50' },
  exportar_datos_paciente: { label: 'Exportó datos del paciente', icon: 'ri-download-2-line', color: 'text-amber-600 bg-amber-50' },
  crear_presupuesto: { label: 'Creó un presupuesto', icon: 'ri-file-add-line', color: 'text-indigo-600 bg-indigo-50' },
  editar_presupuesto: { label: 'Editó un presupuesto', icon: 'ri-edit-line', color: 'text-indigo-600 bg-indigo-50' },
  borrar_presupuesto: { label: 'Borró un borrador de presupuesto', icon: 'ri-delete-bin-line', color: 'text-rose-600 bg-rose-50' },
  enviar_presupuesto: { label: 'Envió un presupuesto por WhatsApp', icon: 'ri-whatsapp-line', color: 'text-emerald-600 bg-emerald-50' },
  reenviar_presupuesto: { label: 'Reenvió un presupuesto', icon: 'ri-whatsapp-line', color: 'text-emerald-600 bg-emerald-50' },
  presupuesto_aceptado: { label: 'Marcó un presupuesto como aceptado', icon: 'ri-check-line', color: 'text-emerald-600 bg-emerald-50' },
  presupuesto_rechazado: { label: 'Marcó un presupuesto como rechazado', icon: 'ri-close-line', color: 'text-rose-600 bg-rose-50' },
  presupuesto_caducado: { label: 'Marcó un presupuesto como caducado', icon: 'ri-time-line', color: 'text-amber-600 bg-amber-50' },
  presupuesto_visto_por_paciente: { label: 'El paciente abrió su presupuesto', icon: 'ri-eye-line', color: 'text-slate-600 bg-slate-100' },
  presupuesto_aceptado_por_paciente: { label: 'El paciente aceptó su presupuesto', icon: 'ri-checkbox-circle-line', color: 'text-emerald-600 bg-emerald-50' },
  presupuesto_rechazado_por_paciente: { label: 'El paciente rechazó su presupuesto', icon: 'ri-close-circle-line', color: 'text-rose-600 bg-rose-50' },
  recordatorio_presupuesto_automatico: { label: 'Recordatorio automático de presupuesto', icon: 'ri-robot-2-line', color: 'text-slate-600 bg-slate-100' },
  mfa_activado: { label: 'Activó la verificación en dos pasos', icon: 'ri-shield-check-line', color: 'text-emerald-600 bg-emerald-50' },
  mfa_desactivado: { label: 'Desactivó la verificación en dos pasos', icon: 'ri-shield-cross-line', color: 'text-rose-600 bg-rose-50' },
  asistente_ia_activado: { label: 'Activó el asistente IA de WhatsApp', icon: 'ri-sparkling-2-line', color: 'text-violet-600 bg-violet-50' },
  asistente_ia_desactivado: { label: 'Desactivó el asistente IA de WhatsApp', icon: 'ri-sparkling-2-line', color: 'text-slate-600 bg-slate-100' },
  login: { label: 'Inició sesión', icon: 'ri-login-box-line', color: 'text-slate-600 bg-slate-100' },
  logout: { label: 'Cerró sesión', icon: 'ri-logout-box-line', color: 'text-slate-600 bg-slate-100' },
};

const FILTROS = [
  { key: '', label: 'Todo' },
  { key: 'paciente', label: 'Datos de pacientes' },
  { key: 'presupuesto', label: 'Presupuestos' },
  { key: 'sesion', label: 'Sesiones y seguridad' },
];

export default function AuditoriaPage() {
  const [registros, setRegistros] = useState<Registro[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [entidad, setEntidad] = useState('');
  const [desde, setDesde] = useState(() => new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
  const [busqueda, setBusqueda] = useState('');

  useEffect(() => {
    let activo = true;
    const qs = new URLSearchParams({ limit: '1000', desde });
    if (entidad) qs.set('entidad', entidad);
    apiFetch(`/api/audit?${qs.toString()}`)
      .then((res) => res.json())
      .then((json) => {
        if (!activo) return;
        if (!json.success) throw new Error(json.error);
        setError(null);
        setRegistros(json.registros);
      })
      .catch((e) => { if (activo) setError(errorMessage(e, 'No se pudo cargar el registro.')); })
      .finally(() => { if (activo) setLoading(false); });
    return () => { activo = false; };
  }, [entidad, desde]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return registros;
    return registros.filter((r) =>
      [r.user_email, r.perfil, r.entidad_id, JSON.stringify(r.detalle || {}), ACCIONES[r.accion]?.label]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [registros, busqueda]);

  const exportarCsv = () => {
    const cab = ['fecha', 'usuario', 'perfil', 'accion', 'entidad', 'id', 'detalle', 'ip'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const filas = filtrados.map((r) => [r.created_at, r.user_email, r.perfil, r.accion, r.entidad, r.entidad_id, JSON.stringify(r.detalle || {}), r.ip].map(esc).join(';'));
    const blob = new Blob(['﻿' + [cab.join(';'), ...filas].join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `registro-accesos-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="p-4 lg:p-8">
      <div className="mb-6 lg:mb-8">
        <h1 className="text-2xl lg:text-3xl font-bold text-gray-900 mb-2">Registro de accesos</h1>
        <p className="text-sm lg:text-base text-gray-600">Quién ha consultado o modificado datos de pacientes, cuándo y desde dónde. Es de solo lectura: nadie de la clínica puede editarlo ni borrarlo.</p>
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 lg:p-6">
        <div className="flex flex-col lg:flex-row gap-3 lg:items-center mb-4">
          <div className="flex gap-1.5 overflow-x-auto">
            {FILTROS.map((f) => (
              <button key={f.key} onClick={() => { if (f.key !== entidad) { setLoading(true); setEntidad(f.key); } }} className={`px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap cursor-pointer ${entidad === f.key ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>{f.label}</button>
            ))}
          </div>
          <div className="flex gap-2 lg:ml-auto">
            <input type="date" value={desde} onChange={(e) => { setLoading(true); setDesde(e.target.value); }} className="px-3 py-2 border border-gray-300 rounded-lg text-sm" title="Desde" />
            <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar usuario, paciente..." className="px-3 py-2 border border-gray-300 rounded-lg text-sm flex-1 lg:w-64" />
            <button onClick={exportarCsv} disabled={filtrados.length === 0} className="px-3 py-2 rounded-lg border border-gray-300 text-sm font-semibold hover:bg-gray-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"><i className="ri-download-2-line"></i> CSV</button>
          </div>
        </div>

        {error && <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">{error}</div>}

        {loading ? (
          <div className="py-16 flex justify-center"><div className="w-10 h-10 border-4 border-sky-500 border-t-transparent rounded-full animate-spin"></div></div>
        ) : filtrados.length === 0 ? (
          <div className="text-center py-16 text-gray-500 text-sm">No hay registros en este periodo.</div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {filtrados.map((r) => {
              const a = ACCIONES[r.accion] || { label: r.accion, icon: 'ri-information-line', color: 'text-gray-600 bg-gray-100' };
              const sujeto = r.detalle?.nombre || r.detalle?.paciente || r.detalle?.numero || (r.entidad_id ? `#${r.entidad_id}` : '');
              return (
                <li key={r.id} className="py-3 flex gap-3 items-start">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${a.color}`}><i className={`${a.icon} text-lg`}></i></div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-gray-900"><b>{r.perfil || r.user_email || 'Sistema / paciente'}</b> · {a.label}{sujeto ? <> · <span className="font-medium">{String(sujeto)}</span></> : null}</div>
                    <div className="text-xs text-gray-500">{new Date(r.created_at).toLocaleString('es-ES')}{r.user_email && r.perfil ? ` · cuenta ${r.user_email}` : ''}{r.ip ? ` · IP ${r.ip}` : ''}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
