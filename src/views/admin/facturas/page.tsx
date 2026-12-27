import { useState, useMemo, useEffect, useCallback } from 'react';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { getViewCache, setViewCache } from '@/utils/view-cache';
import { Link } from 'react-router-dom';
import { supabase } from '../../../lib/supabase';
import InvoiceTable from './components/InvoiceTable';
import InvoiceDetailModal from './components/InvoiceDetailModal';
import ChangeStatusModal from './components/ChangeStatusModal';
import DeleteInvoiceModal from './components/DeleteInvoiceModal';
import SendToAdvisorModal from './components/SendToAdvisorModal';

interface Factura {
  id: string;
  paciente: string;
  pacienteId: number | null;
  fecha: string;
  fechaVencimiento: string;
  concepto: string;
  baseImponible: number;
  iva: number;
  total: number;
  estado: string;
  metodoPago: string | null;
  notas: string;
  pdfUrl?: string | null;
  _originalId?: number;
}

export default function Facturas() {
  const { user: currentUser } = useCurrentUser();
  const clinicId = currentUser.id_clinica ?? null;
  const cached = getViewCache<Factura[]>(clinicId, 'facturas');

  const [facturas, setFacturas] = useState<Factura[]>(cached ?? []);
  const [loading, setLoading] = useState<boolean>(!cached);
  const [searchTerm, setSearchTerm] = useState('');
  const [estadoFilter, setEstadoFilter] = useState('Todos');
  const [dateRange, setDateRange] = useState({ start: '', end: '' });
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  const [selectedFactura, setSelectedFactura] = useState<any>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [, setDeleteError] = useState<string | null>(null);
  const [showAdvisorModal, setShowAdvisorModal] = useState(false);

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState<string | null>(null);

  const [showBulkStatusModal, setShowBulkStatusModal] = useState(false);
  const [bulkStatus, setBulkStatus] = useState('Pagada');
  const [bulkUpdating, setBulkUpdating] = useState(false);
  const [bulkStatusError, setBulkStatusError] = useState<string | null>(null);

  useEffect(() => {
    if (!clinicId) return;
    const hasCache = Boolean(getViewCache<Factura[]>(clinicId, 'facturas'));
    void fetchFacturas(!hasCache);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicId]);

  const fetchFacturas = async (showLoader = false) => {
    if (showLoader) setLoading(true);
    try {
      const { data, error } = await supabase
        .from('facturas')
        .select('*')
        .eq('id_clinica', clinicId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const mappedFacturas: Factura[] = (data || []).map((f: any) => ({
        id: f.numero_factura || `FAC-${f.id_factura}`,
        paciente: f.cliente_nombre || '',
        pacienteId: null,
        fecha: f.fecha_emision || '',
        fechaVencimiento: f.fecha_vencimiento || '',
        concepto: f.concepto || '',
        baseImponible: parseFloat(f.base_imponible) || 0,
        iva: parseFloat(f.importe_iva) || 0,
        total: parseFloat(f.total) || 0,
        estado: f.estado || 'Borrador',
        metodoPago: f.metodo_pago,
        notas: f.notas || '',
        pdfUrl: f.pdf_url || null,
        _originalId: f.id_factura,
      }));

      setFacturas(mappedFacturas);
      if (clinicId) {
        setViewCache(clinicId, 'facturas', mappedFacturas);
      }
    } catch (error) {
      console.error('Error al cargar facturas:', error);
    } finally {
      if (showLoader) setLoading(false);
    }
  };

  const filteredFacturas = useMemo(() => {
    return facturas.filter((factura) => {
      const matchSearch =
        factura.paciente.toLowerCase().includes(searchTerm.toLowerCase()) ||
        factura.id.toLowerCase().includes(searchTerm.toLowerCase());
      const matchEstado = estadoFilter === 'Todos' || factura.estado.toLowerCase() === estadoFilter.toLowerCase();
      const matchDateStart = !dateRange.start || factura.fecha >= dateRange.start;
      const matchDateEnd = !dateRange.end || factura.fecha <= dateRange.end;
      return matchSearch && matchEstado && matchDateStart && matchDateEnd;
    });
  }, [facturas, searchTerm, estadoFilter, dateRange]);

  const stats = useMemo(() => {
    const total = facturas.reduce((sum, f) => sum + f.total, 0);
    const pagadas = facturas.filter((f) => f.estado.toLowerCase() === 'pagada').reduce((sum, f) => sum + f.total, 0);
    const pendientes = facturas.filter((f) => f.estado.toLowerCase() === 'emitida').reduce((sum, f) => sum + f.total, 0);
    const borradores = facturas.filter((f) => f.estado.toLowerCase() === 'borrador').length;
    return { total, pagadas, pendientes, borradores };
  }, [facturas]);

  const activeExtraFilters =
    (estadoFilter !== 'Todos' ? 1 : 0) + (dateRange.start ? 1 : 0) + (dateRange.end ? 1 : 0);

  const handleViewDetail = (factura: any) => {
    setSelectedFactura(factura);
    setShowDetailModal(true);
  };

  const handleChangeStatus = (factura: any) => {
    setSelectedFactura(factura);
    setShowStatusModal(true);
  };

  const handleSaveStatus = async (newStatus: string) => {
    if (selectedFactura) {
      const originalId = (selectedFactura as any)._originalId;
      if (originalId) {
        const { error } = await supabase
          .from('facturas')
          .update({ estado: newStatus, updated_at: new Date().toISOString() })
          .eq('id_factura', originalId);
        if (error) {
          console.error('Error al actualizar estado:', error);
          return;
        }
      }
      setFacturas((prev) => {
        const next = prev.map((f) => (f.id === selectedFactura.id ? { ...f, estado: newStatus } : f));
        if (clinicId) setViewCache(clinicId, 'facturas', next);
        return next;
      });
    }
  };

  const handleDeleteClick = (factura: any) => {
    setSelectedFactura(factura);
    setDeleteError(null);
    setShowDeleteModal(true);
  };

  const deletePdfFromStorage = async (pdfUrl: string) => {
    try {
      const match = pdfUrl.match(/\/storage\/v1\/object\/public\/([^/]+)\/(.+?)(\?.*)?$/);
      if (!match) return;
      const bucket = match[1];
      const path = decodeURIComponent(match[2]);
      await supabase.storage.from(bucket).remove([path]);
    } catch (err) {
      console.warn('No se pudo eliminar el PDF del storage:', err);
    }
  };

  const handleConfirmDelete = async (factura: any) => {
    const originalId = factura._originalId;
    if (!originalId) {
      setDeleteError('No se pudo identificar la factura.');
      return;
    }

    const { error } = await supabase.from('facturas').delete().eq('id_factura', originalId);

    if (error) {
      setDeleteError('Error al eliminar la factura. Inténtalo de nuevo.');
      return;
    }

    if (factura.pdfUrl) {
      await deletePdfFromStorage(factura.pdfUrl);
    }

    setFacturas((prev) => {
      const next = prev.filter((f) => (f as any)._originalId !== originalId);
      if (clinicId) setViewCache(clinicId, 'facturas', next);
      return next;
    });
    setSelectedIds((prev) => prev.filter((id) => id !== originalId));
    setShowDeleteModal(false);
    setSelectedFactura(null);
  };

  const handleSelectionChange = useCallback((ids: number[]) => {
    setSelectedIds(ids);
  }, []);

  const handleBulkDelete = async () => {
    setBulkDeleting(true);
    setBulkDeleteError(null);
    try {
      const facturasAEliminar = facturas.filter((f) => selectedIds.includes((f as any)._originalId));

      const { error } = await supabase.from('facturas').delete().in('id_factura', selectedIds);
      if (error) throw error;

      const pdfUrls = facturasAEliminar.map((f) => f.pdfUrl).filter(Boolean) as string[];
      await Promise.all(pdfUrls.map((url) => deletePdfFromStorage(url)));

      setFacturas((prev) => {
        const next = prev.filter((f) => !selectedIds.includes((f as any)._originalId));
        if (clinicId) setViewCache(clinicId, 'facturas', next);
        return next;
      });
      setSelectedIds([]);
      setShowBulkDeleteModal(false);
    } catch (error) {
      console.error('Error al eliminar facturas:', error);
      setBulkDeleteError('Error al eliminar las facturas. Inténtalo de nuevo.');
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleBulkStatusChange = async () => {
    setBulkUpdating(true);
    setBulkStatusError(null);
    try {
      const { error } = await supabase
        .from('facturas')
        .update({ estado: bulkStatus, updated_at: new Date().toISOString() })
        .in('id_factura', selectedIds);

      if (error) throw error;

      setFacturas((prev) => {
        const next = prev.map((f) =>
          selectedIds.includes((f as any)._originalId) ? { ...f, estado: bulkStatus } : f
        );
        if (clinicId) setViewCache(clinicId, 'facturas', next);
        return next;
      });
      setSelectedIds([]);
      setShowBulkStatusModal(false);
    } catch (error) {
      console.error('Error al actualizar estado:', error);
      setBulkStatusError('Error al actualizar el estado. Inténtalo de nuevo.');
    } finally {
      setBulkUpdating(false);
    }
  };

  const selectedFacturasInfo = useMemo(() => {
    return facturas.filter((f) => selectedIds.includes((f as any)._originalId));
  }, [facturas, selectedIds]);

  if (loading) {
    return (
      <div className="space-y-3 animate-pulse max-w-[1600px] mx-auto">
        <div className="h-9 w-48 bg-slate-200/80 rounded-xl" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
          <div className="h-20 bg-white rounded-2xl border border-gray-200/80" />
          <div className="h-20 bg-white rounded-2xl border border-gray-200/80" />
          <div className="h-20 bg-white rounded-2xl border border-gray-200/80" />
          <div className="h-20 bg-white rounded-2xl border border-gray-200/80" />
        </div>
        <div className="h-72 bg-white rounded-2xl border border-gray-200/80" />
      </div>
    );
  }

  return (
    <div className="space-y-3.5 sm:space-y-5 max-w-[1600px] mx-auto">
      {/* Cabecera compacta con botones en 1 fila en móvil */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900">Facturas</h1>
          <p className="text-xs sm:text-sm text-gray-500 hidden sm:block mt-0.5">
            Control de facturación, estados de cobro y envío a asesoría
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAdvisorModal(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 h-10 bg-white border border-teal-600 text-teal-700 rounded-xl hover:bg-teal-50 transition-colors font-semibold text-xs sm:text-sm cursor-pointer whitespace-nowrap"
          >
            <i className="ri-mail-send-line text-base"></i>
            <span className="hidden md:inline">Enviar al asesor</span>
            <span className="md:hidden">Asesor</span>
          </button>
          <Link
            to="/admin/procesar-factura"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 h-10 bg-teal-600 text-white rounded-xl hover:bg-teal-700 transition-colors font-semibold text-xs sm:text-sm cursor-pointer whitespace-nowrap shadow-2xs"
          >
            <i className="ri-sparkling-line text-base"></i>
            <span className="hidden md:inline">Procesar Factura IA</span>
            <span className="md:hidden">Procesar IA</span>
          </Link>
        </div>
      </div>

      {/* KPIs Bento 2x2 compactos */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-white rounded-2xl border border-gray-200/80 p-3 sm:p-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-gray-500 truncate">Total</p>
            <p className="text-base sm:text-2xl font-bold text-gray-900 mt-0.5 truncate">{stats.total.toFixed(2)} €</p>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 bg-teal-50 text-teal-600 rounded-xl flex items-center justify-center shrink-0">
            <i className="ri-money-euro-circle-line text-lg sm:text-xl"></i>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200/80 p-3 sm:p-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-gray-500 truncate">Cobrado</p>
            <p className="text-base sm:text-2xl font-bold text-emerald-600 mt-0.5 truncate">{stats.pagadas.toFixed(2)} €</p>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 bg-emerald-50 text-emerald-600 rounded-xl flex items-center justify-center shrink-0">
            <i className="ri-checkbox-circle-line text-lg sm:text-xl"></i>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200/80 p-3 sm:p-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-gray-500 truncate">Pendiente</p>
            <p className="text-base sm:text-2xl font-bold text-amber-600 mt-0.5 truncate">{stats.pendientes.toFixed(2)} €</p>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 bg-amber-50 text-amber-600 rounded-xl flex items-center justify-center shrink-0">
            <i className="ri-time-line text-lg sm:text-xl"></i>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200/80 p-3 sm:p-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-gray-500 truncate">Borradores</p>
            <p className="text-base sm:text-2xl font-bold text-gray-900 mt-0.5">{stats.borradores}</p>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 bg-gray-100 text-gray-600 rounded-xl flex items-center justify-center shrink-0">
            <i className="ri-draft-line text-lg sm:text-xl"></i>
          </div>
        </div>
      </div>

      {/* Filtros: en móvil 1 sola línea con botón desplegable de filtros avanzados */}
      <div className="bg-white rounded-2xl border border-gray-200/90 p-3 sm:p-4">
        <div className="flex items-center gap-2 md:grid md:grid-cols-4 md:gap-3">
          <div className="flex-1 md:col-span-2 relative">
            <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"></i>
            <input
              type="search"
              placeholder="Buscar paciente o nº factura..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-10 pl-9 pr-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowMobileFilters((prev) => !prev)}
            className={`md:hidden h-10 px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer flex-shrink-0 ${
              showMobileFilters || activeExtraFilters > 0
                ? 'bg-teal-50 border-teal-200 text-teal-800'
                : 'bg-white border-gray-200 text-gray-700'
            }`}
          >
            <i className="ri-equalizer-line text-sm"></i>
            <span>Filtros</span>
            {activeExtraFilters > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-teal-600 text-white text-[10px] font-bold">
                {activeExtraFilters}
              </span>
            )}
          </button>

          <div className="hidden md:block">
            <select
              value={estadoFilter}
              onChange={(e) => setEstadoFilter(e.target.value)}
              className="w-full h-10 px-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm cursor-pointer"
            >
              <option value="Todos">Todos los estados</option>
              <option value="Borrador">Borrador</option>
              <option value="Emitida">Emitida</option>
              <option value="Pagada">Pagada</option>
              <option value="Cancelada">Cancelada</option>
            </select>
          </div>
          <div className="hidden md:flex gap-2">
            <input
              type="date"
              value={dateRange.start}
              onChange={(e) => setDateRange((prev) => ({ ...prev, start: e.target.value }))}
              className="flex-1 h-10 px-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-teal-500 focus:border-transparent text-xs"
            />
            <input
              type="date"
              value={dateRange.end}
              onChange={(e) => setDateRange((prev) => ({ ...prev, end: e.target.value }))}
              className="flex-1 h-10 px-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-teal-500 focus:border-transparent text-xs"
            />
          </div>
        </div>

        {/* Panel desplegable de estado + fechas en móvil */}
        {showMobileFilters && (
          <div className="md:hidden mt-2.5 pt-2.5 border-t border-gray-100 space-y-2">
            <select
              value={estadoFilter}
              onChange={(e) => setEstadoFilter(e.target.value)}
              className="w-full h-10 px-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-teal-500 text-sm"
            >
              <option value="Todos">Todos los estados</option>
              <option value="Borrador">Borrador</option>
              <option value="Emitida">Emitida</option>
              <option value="Pagada">Pagada</option>
              <option value="Cancelada">Cancelada</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={dateRange.start}
                onChange={(e) => setDateRange((prev) => ({ ...prev, start: e.target.value }))}
                className="w-full h-10 px-2.5 border border-gray-200 rounded-xl text-xs"
              />
              <input
                type="date"
                value={dateRange.end}
                onChange={(e) => setDateRange((prev) => ({ ...prev, end: e.target.value }))}
                className="w-full h-10 px-2.5 border border-gray-200 rounded-xl text-xs"
              />
            </div>
          </div>
        )}

        {(searchTerm || activeExtraFilters > 0) && (
          <div className="mt-2.5 flex justify-end">
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setEstadoFilter('Todos');
                setDateRange({ start: '', end: '' });
              }}
              className="text-xs text-teal-600 hover:text-teal-800 font-semibold cursor-pointer flex items-center gap-1 py-1"
            >
              <i className="ri-close-circle-line"></i>
              Limpiar filtros
            </button>
          </div>
        )}
      </div>

      {/* Barra de acciones masivas */}
      {selectedIds.length > 0 && (
        <div className="bg-teal-50 border border-teal-200 rounded-2xl px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center justify-between sm:justify-start gap-2">
            <span className="text-xs sm:text-sm font-semibold text-teal-900">
              {selectedIds.length} {selectedIds.length === 1 ? 'seleccionada' : 'seleccionadas'}
            </span>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-xs text-teal-700 hover:text-teal-900 font-medium cursor-pointer underline"
            >
              Quitar selección
            </button>
          </div>
          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setBulkStatusError(null);
                setBulkStatus('Pagada');
                setShowBulkStatusModal(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 h-10 bg-teal-600 text-white rounded-xl hover:bg-teal-700 transition-colors font-semibold text-xs sm:text-sm cursor-pointer"
            >
              <i className="ri-refresh-line"></i>
              <span>Estado</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBulkDeleteError(null);
                setShowBulkDeleteModal(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 h-10 bg-rose-600 text-white rounded-xl hover:bg-rose-700 transition-colors font-semibold text-xs sm:text-sm cursor-pointer"
            >
              <i className="ri-delete-bin-line"></i>
              <span>Eliminar ({selectedIds.length})</span>
            </button>
          </div>
        </div>
      )}

      {/* Tabla / Tarjetas de facturas */}
      <InvoiceTable
        facturas={filteredFacturas}
        onViewDetail={handleViewDetail}
        onChangeStatus={handleChangeStatus}
        onDelete={handleDeleteClick}
        onSelectionChange={handleSelectionChange}
      />

      {showDetailModal && (
        <InvoiceDetailModal
          factura={selectedFactura}
          onClose={() => {
            setShowDetailModal(false);
            setSelectedFactura(null);
          }}
        />
      )}
      {showStatusModal && (
        <ChangeStatusModal
          factura={selectedFactura}
          onClose={() => {
            setShowStatusModal(false);
            setSelectedFactura(null);
          }}
          onSave={handleSaveStatus}
        />
      )}
      {showDeleteModal && (
        <DeleteInvoiceModal
          factura={selectedFactura}
          onClose={() => {
            setShowDeleteModal(false);
            setSelectedFactura(null);
            setDeleteError(null);
          }}
          onConfirm={handleConfirmDelete}
        />
      )}

      {showBulkStatusModal && (
        <div className="fixed inset-0 bg-black/50 flex items-end md:items-center justify-center z-50 p-0 md:p-4">
          <div className="bg-white rounded-t-2xl md:rounded-2xl shadow-xl w-full md:max-w-md max-h-[92dvh] overflow-y-auto">
            <div className="p-5">
              <div className="flex items-center gap-3.5 mb-4">
                <div className="w-11 h-11 flex items-center justify-center bg-teal-100 rounded-xl shrink-0">
                  <i className="ri-refresh-line text-teal-600 text-xl"></i>
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-gray-900">Cambiar estado en masa</h3>
                  <p className="text-xs text-gray-500 truncate">
                    {selectedIds.length} {selectedIds.length === 1 ? 'factura seleccionada' : 'facturas seleccionadas'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 mb-4">
                {[
                  { value: 'Borrador', icon: 'ri-draft-line', color: 'border-gray-200 text-gray-700', active: 'border-gray-500 bg-gray-100 text-gray-800' },
                  { value: 'Emitida', icon: 'ri-send-plane-line', color: 'border-gray-200 text-gray-700', active: 'border-teal-500 bg-teal-50 text-teal-800' },
                  { value: 'Pagada', icon: 'ri-checkbox-circle-line', color: 'border-gray-200 text-gray-700', active: 'border-emerald-500 bg-emerald-50 text-emerald-800' },
                  { value: 'Cancelada', icon: 'ri-close-circle-line', color: 'border-gray-200 text-gray-700', active: 'border-rose-400 bg-rose-50 text-rose-700' },
                ].map((opt) => (
                  <button
                    type="button"
                    key={opt.value}
                    onClick={() => setBulkStatus(opt.value)}
                    className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl border-2 text-sm font-medium transition-all cursor-pointer min-h-[48px] ${
                      bulkStatus === opt.value ? opt.active : opt.color + ' hover:bg-gray-50'
                    }`}
                  >
                    <i className={`${opt.icon} text-base shrink-0`}></i>
                    <span className="truncate">{opt.value}</span>
                    {bulkStatus === opt.value && <i className="ri-check-line ml-auto text-base shrink-0"></i>}
                  </button>
                ))}
              </div>

              <div className="bg-gray-50 rounded-xl p-3 mb-4 max-h-32 overflow-y-auto space-y-1">
                {selectedFacturasInfo.map((f) => (
                  <div key={f.id} className="text-xs text-gray-700 flex items-center gap-2">
                    <i className="ri-file-text-line text-gray-400 shrink-0"></i>
                    <span className="font-semibold truncate">{f.id}</span>
                    <span className="text-gray-400 shrink-0">·</span>
                    <span className="truncate">{f.paciente}</span>
                  </div>
                ))}
              </div>

              {bulkStatusError && (
                <p className="text-xs text-rose-600 bg-rose-50 rounded-xl px-3 py-2 mb-4">
                  <i className="ri-error-warning-line mr-1"></i>
                  {bulkStatusError}
                </p>
              )}

              <div className="flex gap-2.5 justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setShowBulkStatusModal(false);
                    setBulkStatusError(null);
                  }}
                  disabled={bulkUpdating}
                  className="flex-1 sm:flex-none px-4 h-11 border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleBulkStatusChange}
                  disabled={bulkUpdating}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 h-11 bg-teal-600 text-white rounded-xl hover:bg-teal-700 transition-colors text-sm font-semibold cursor-pointer disabled:opacity-70"
                >
                  {bulkUpdating ? 'Actualizando...' : `Aplicar: ${bulkStatus}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showBulkDeleteModal && (
        <div className="fixed inset-0 bg-black/50 flex items-end md:items-center justify-center z-50 p-0 md:p-4">
          <div className="bg-white rounded-t-2xl md:rounded-2xl shadow-xl w-full md:max-w-md max-h-[92dvh] overflow-y-auto">
            <div className="p-5">
              <div className="flex items-center gap-3.5 mb-4">
                <div className="w-11 h-11 flex items-center justify-center bg-rose-100 rounded-xl shrink-0">
                  <i className="ri-delete-bin-line text-rose-600 text-xl"></i>
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-gray-900">Eliminar facturas</h3>
                  <p className="text-xs text-gray-500">Esta acción no se puede deshacer</p>
                </div>
              </div>

              <ul className="bg-gray-50 rounded-xl p-3 mb-4 max-h-36 overflow-y-auto space-y-1">
                {selectedFacturasInfo.map((f) => (
                  <li key={f.id} className="text-xs text-gray-700 flex items-center gap-2">
                    <i className="ri-file-text-line text-gray-400 shrink-0"></i>
                    <span className="font-semibold truncate">{f.id}</span>
                    <span className="text-gray-400 shrink-0">·</span>
                    <span className="truncate">{f.paciente}</span>
                  </li>
                ))}
              </ul>

              {bulkDeleteError && (
                <p className="text-xs text-rose-600 bg-rose-50 rounded-xl px-3 py-2 mb-4">
                  <i className="ri-error-warning-line mr-1"></i>
                  {bulkDeleteError}
                </p>
              )}

              <div className="flex gap-2.5 justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setShowBulkDeleteModal(false);
                    setBulkDeleteError(null);
                  }}
                  disabled={bulkDeleting}
                  className="flex-1 sm:flex-none px-4 h-11 border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleBulkDelete}
                  disabled={bulkDeleting}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 h-11 bg-rose-600 text-white rounded-xl hover:bg-rose-700 transition-colors text-sm font-semibold cursor-pointer disabled:opacity-70"
                >
                  {bulkDeleting ? 'Eliminando...' : 'Confirmar eliminación'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showAdvisorModal && (
        <SendToAdvisorModal
          facturas={filteredFacturas}
          onClose={() => setShowAdvisorModal(false)}
        />
      )}
    </div>
  );
}
