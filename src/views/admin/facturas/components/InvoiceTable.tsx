import { useState, useEffect } from 'react';
import { supabase } from '../../../../lib/supabase';
import { abrirArchivoPrivado } from '@/utils/api-client';

// El bucket es privado: se descarga con un enlace temporal del servidor
const triggerDownload = (url: string, filename: string) => abrirArchivoPrivado(url, filename);

interface Invoice {
  id: string;
  paciente: string;
  fecha: string;
  iva: number;
  total: number;
  estado: string;
  pdfUrl?: string | null;
  _originalId?: number;
}

interface InvoiceTableProps {
  facturas: Invoice[];
  onViewDetail: (factura: Invoice) => void;
  onChangeStatus: (factura: Invoice) => void;
  onDelete: (factura: Invoice) => void;
  onSelectionChange?: (selectedIds: number[]) => void;
}

export default function InvoiceTable({ facturas, onViewDetail, onChangeStatus, onDelete, onSelectionChange }: InvoiceTableProps) {
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const [updatingStatus, setUpdatingStatus] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const totalPages = Math.ceil(facturas.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentFacturas = facturas.slice(startIndex, endIndex);

  // Notificar al padre cuando cambia la selección
  useEffect(() => {
    onSelectionChange?.(Array.from(selectedIds));
  }, [selectedIds, onSelectionChange]);

  // Limpiar selección cuando cambian las facturas (ej: tras eliminar)
  useEffect(() => {
    setSelectedIds(new Set());
  }, [facturas.length]);

  const currentPageOriginalIds = currentFacturas
    .map(f => (f as any)._originalId as number)
    .filter(Boolean);

  const allCurrentSelected =
    currentPageOriginalIds.length > 0 &&
    currentPageOriginalIds.every(id => selectedIds.has(id));

  const someCurrentSelected =
    currentPageOriginalIds.some(id => selectedIds.has(id)) && !allCurrentSelected;

  const handleSelectAll = () => {
    if (allCurrentSelected) {
      setSelectedIds(prev => {
        const next = new Set(prev);
        currentPageOriginalIds.forEach(id => next.delete(id));
        return next;
      });
    } else {
      setSelectedIds(prev => {
        const next = new Set(prev);
        currentPageOriginalIds.forEach(id => next.add(id));
        return next;
      });
    }
  };

  const handleSelectOne = (originalId: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(originalId)) {
        next.delete(originalId);
      } else {
        next.add(originalId);
      }
      return next;
    });
  };

  const getStatusColor = (status: string) => {
    const statusLower = status.toLowerCase();
    switch (statusLower) {
      case 'pagada': return 'bg-green-100 text-green-700 border-green-200';
      case 'emitida': return 'bg-blue-100 text-blue-700 border-blue-200';
      case 'cancelada': return 'bg-red-100 text-red-700 border-red-200';
      case 'borrador': return 'bg-gray-100 text-gray-700 border-gray-200';
      default: return 'bg-gray-100 text-gray-700 border-gray-200';
    }
  };

  const getStatusBadge = (status: string) => {
    const statusLower = status.toLowerCase();
    switch (statusLower) {
      case 'pagada': return { color: 'bg-green-100 text-green-700', icon: 'ri-checkbox-circle-fill', label: 'Pagada' };
      case 'emitida': return { color: 'bg-blue-100 text-blue-700', icon: 'ri-file-text-fill', label: 'Emitida' };
      case 'cancelada': return { color: 'bg-red-100 text-red-700', icon: 'ri-close-circle-fill', label: 'Cancelada' };
      case 'borrador': return { color: 'bg-gray-100 text-gray-700', icon: 'ri-draft-fill', label: 'Borrador' };
      default: return { color: 'bg-gray-100 text-gray-700', icon: 'ri-file-line', label: status };
    }
  };

  const handleStatusChange = async (factura: Invoice, newStatus: string) => {
    const originalId = (factura as any)._originalId;
    if (!originalId) return;

    setUpdatingStatus(factura.id);
    try {
      const { error } = await supabase
        .from('facturas')
        .update({ estado: newStatus, updated_at: new Date().toISOString() })
        .eq('id_factura', originalId);

      if (error) throw error;
      window.location.reload();
    } catch (error) {
      console.error('Error al actualizar estado:', error);
    } finally {
      setUpdatingStatus(null);
    }
  };

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200">
      {/* Vista de tabla para desktop */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="px-4 py-3 w-10">
                <div className="w-5 h-5 flex items-center justify-center">
                  <input
                    type="checkbox"
                    checked={allCurrentSelected}
                    ref={el => { if (el) el.indeterminate = someCurrentSelected; }}
                    onChange={handleSelectAll}
                    className="w-4 h-4 rounded border-gray-300 text-teal-600 cursor-pointer accent-teal-600"
                    title="Seleccionar todos"
                  />
                </div>
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Nº Factura</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Paciente</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider hidden lg:table-cell">Fecha</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Total</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider hidden lg:table-cell">IVA</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Estado</th>
              <th className="sticky right-0 bg-gray-50 px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider border-l border-gray-200 shadow-[-4px_0_8px_-2px_rgba(0,0,0,0.06)]">Acciones</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {currentFacturas.map((factura) => {
              const originalId = (factura as any)._originalId as number;
              const isSelected = selectedIds.has(originalId);
              return (
                <tr
                  key={factura.id}
                  className={`hover:bg-gray-50 transition-colors ${isSelected ? 'bg-teal-50' : ''}`}
                >
                  <td className="px-4 py-4 w-10">
                    <div className="w-5 h-5 flex items-center justify-center">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleSelectOne(originalId)}
                        className="w-4 h-4 rounded border-gray-300 text-teal-600 cursor-pointer accent-teal-600"
                      />
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{factura.id}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{factura.paciente}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600 hidden lg:table-cell">
                    {new Date(factura.fecha).toLocaleDateString('es-ES')}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-gray-900">
                    {factura.total.toFixed(2)} €
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 hidden lg:table-cell">
                    {factura.iva.toFixed(2)} €
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <select
                      value={factura.estado.toLowerCase()}
                      onChange={(e) => handleStatusChange(factura, e.target.value)}
                      disabled={updatingStatus === factura.id}
                      className={`text-xs font-medium px-3 py-1.5 rounded-full border cursor-pointer transition-all ${getStatusColor(factura.estado)} ${
                        updatingStatus === factura.id ? 'opacity-50 cursor-wait' : 'hover:shadow-sm'
                      }`}
                    >
                      <option value="borrador">Borrador</option>
                      <option value="emitida">Emitida</option>
                      <option value="pagada">Pagada</option>
                      <option value="cancelada">Cancelada</option>
                    </select>
                  </td>
                  <td className={`sticky right-0 px-4 py-4 whitespace-nowrap text-right text-sm font-medium border-l border-gray-200 shadow-[-4px_0_8px_-2px_rgba(0,0,0,0.06)] ${isSelected ? 'bg-teal-50' : 'bg-white'}`}>
                    <button
                      onClick={() => factura.pdfUrl ? abrirArchivoPrivado(factura.pdfUrl) : undefined}
                      className={`mr-3 ${factura.pdfUrl ? 'text-gray-500 hover:text-gray-800 cursor-pointer' : 'text-gray-300 cursor-not-allowed'}`}
                      title={factura.pdfUrl ? 'Ver factura' : 'PDF no disponible'}
                    >
                      <i className="ri-eye-line text-lg"></i>
                    </button>
                    {factura.pdfUrl ? (
                      <button
                        onClick={() => triggerDownload(factura.pdfUrl!, `${factura.id}.pdf`)}
                        className="text-gray-500 hover:text-gray-800 mr-3 cursor-pointer"
                        title="Descargar PDF"
                      >
                        <i className="ri-download-line text-lg"></i>
                      </button>
                    ) : (
                      <button
                        disabled
                        className="text-gray-300 mr-3 cursor-not-allowed"
                        title="PDF no disponible"
                      >
                        <i className="ri-download-line text-lg"></i>
                      </button>
                    )}
                    <button
                      onClick={() => onDelete(factura)}
                      className="text-red-400 hover:text-red-600 cursor-pointer"
                      title="Eliminar factura"
                    >
                      <i className="ri-delete-bin-line text-lg"></i>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Vista de tarjetas para móvil */}
      <div className="md:hidden p-3 space-y-2.5">
        {currentFacturas.map((factura) => {
          const originalId = (factura as any)._originalId as number;
          const isSelected = selectedIds.has(originalId);
          const statusBadge = getStatusBadge(factura.estado);
          
          return (
            <div
              key={factura.id}
              className={`cv-auto border rounded-2xl p-3.5 transition-all ${
                isSelected ? 'bg-teal-50/70 border-teal-300' : 'bg-white border-gray-200/90'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <label className="w-8 h-8 flex items-center justify-center flex-shrink-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => handleSelectOne(originalId)}
                    className="w-4 h-4 rounded border-gray-300 text-teal-600 cursor-pointer accent-teal-600"
                  />
                </label>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-gray-900 text-sm truncate">
                      {factura.id}
                    </h3>
                    <span className="font-bold text-gray-900 text-sm whitespace-nowrap">
                      {factura.total.toFixed(2)} €
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 truncate mt-0.5">{factura.paciente || 'Sin paciente'}</p>
                  <div className="flex items-center gap-2 text-[11px] text-gray-400 mt-1">
                    <span>{factura.fecha ? new Date(factura.fecha).toLocaleDateString('es-ES') : '—'}</span>
                    <span>·</span>
                    <span>IVA {factura.iva.toFixed(2)} €</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2.5 mt-2.5 border-t border-gray-100 gap-2">
                <button
                  type="button"
                  onClick={() => onChangeStatus(factura)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer ${statusBadge.color}`}
                >
                  <i className={statusBadge.icon}></i>
                  <span>{statusBadge.label}</span>
                  <i className="ri-arrow-down-s-line text-xs opacity-70"></i>
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => factura.pdfUrl ? abrirArchivoPrivado(factura.pdfUrl) : onViewDetail(factura)}
                    className="w-9 h-9 flex items-center justify-center text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer"
                    title={factura.pdfUrl ? 'Ver PDF' : 'Ver detalle'}
                  >
                    <i className="ri-eye-line text-lg"></i>
                  </button>
                  {factura.pdfUrl && (
                    <button
                      type="button"
                      onClick={() => triggerDownload(factura.pdfUrl!, `${factura.id}.pdf`)}
                      className="w-9 h-9 flex items-center justify-center text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer"
                      title="Descargar PDF"
                    >
                      <i className="ri-download-line text-lg"></i>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDelete(factura)}
                    className="w-9 h-9 flex items-center justify-center text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                    title="Eliminar"
                  >
                    <i className="ri-delete-bin-line text-lg"></i>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Paginación adaptada a móvil */}
      {totalPages > 1 && (
        <div className="px-4 lg:px-6 py-4 border-t border-gray-200 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-sm text-gray-600 order-2 sm:order-1">
            Mostrando {startIndex + 1} - {Math.min(endIndex, facturas.length)} de {facturas.length}
          </div>
          <div className="flex items-center gap-2 order-1 sm:order-2">
            <button
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              disabled={currentPage === 1}
              className="px-4 py-2.5 border border-gray-300 rounded-md text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap min-h-[44px] flex items-center gap-1"
            >
              <i className="ri-arrow-left-s-line"></i>
              <span className="hidden sm:inline">Anterior</span>
            </button>
            
            {/* Páginas en desktop */}
            <div className="hidden sm:flex gap-2">
              {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  className={`w-10 h-10 flex items-center justify-center border rounded-md text-sm font-medium cursor-pointer ${
                    currentPage === page
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'border-gray-300 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  {page}
                </button>
              ))}
            </div>

            {/* Indicador de página en móvil */}
            <div className="sm:hidden text-sm text-gray-600 font-medium px-3">
              {currentPage} / {totalPages}
            </div>

            <button
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              disabled={currentPage === totalPages}
              className="px-4 py-2.5 border border-gray-300 rounded-md text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap min-h-[44px] flex items-center gap-1"
            >
              <span className="hidden sm:inline">Siguiente</span>
              <i className="ri-arrow-right-s-line"></i>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}