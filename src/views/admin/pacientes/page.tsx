import { useState, useEffect } from 'react';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { getViewCache, setViewCache } from '@/utils/view-cache';
import { supabase } from '../../../lib/supabase';
import Patient360Drawer from './components/Patient360Drawer';

interface Paciente {
  id_cliente: number;
  nombre: string;
  telefono: string;
  id_clinica: number;
  created_at: string;
  updated_at: string;
}

function buildContactUrls(telefono: string) {
  const digits = (telefono || '').replace(/\D/g, '');
  const intl = digits.length === 9 ? `34${digits}` : digits;
  return {
    wa: intl ? `https://wa.me/${intl}` : '',
    tel: digits ? `tel:${telefono.replace(/\s/g, '')}` : '',
  };
}

export default function PacientesPage() {
  const { user: currentUser } = useCurrentUser();
  const clinicId = currentUser.id_clinica ?? null;
  const cached = getViewCache<Paciente[]>(clinicId, 'pacientes');

  const [pacientes, setPacientes] = useState<Paciente[]>(cached ?? []);
  const [loading, setLoading] = useState<boolean>(!cached);
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPaciente, setEditingPaciente] = useState<Paciente | null>(null);
  const [selectedPatient360, setSelectedPatient360] = useState<Paciente | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const [formData, setFormData] = useState({
    nombre: '',
    telefono: '',
  });

  useEffect(() => {
    if (!clinicId) return;
    const hasCache = Boolean(getViewCache<Paciente[]>(clinicId, 'pacientes'));
    void cargarPacientes(!hasCache);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicId]);

  const cargarPacientes = async (showLoader = false) => {
    try {
      if (showLoader) setLoading(true);
      const { data, error } = await supabase
        .from('clientes')
        .select('*')
        .eq('id_clinica', clinicId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      const list = (data as Paciente[]) || [];
      setPacientes(list);
      if (clinicId) {
        setViewCache(clinicId, 'pacientes', list);
      }
    } catch (error) {
      console.error('Error al cargar pacientes:', error);
    } finally {
      if (showLoader) setLoading(false);
    }
  };

  const filteredPacientes = pacientes.filter((paciente) => {
    const q = searchTerm.toLowerCase();
    return (
      (paciente.nombre || '').toLowerCase().includes(q) ||
      (paciente.telefono || '').includes(searchTerm)
    );
  });

  const totalPages = Math.ceil(filteredPacientes.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedPacientes = filteredPacientes.slice(startIndex, startIndex + itemsPerPage);

  const handleOpenModal = (paciente?: Paciente) => {
    if (paciente) {
      setEditingPaciente(paciente);
      setFormData({
        nombre: paciente.nombre,
        telefono: paciente.telefono,
      });
    } else {
      setEditingPaciente(null);
      setFormData({
        nombre: '',
        telefono: '',
      });
    }
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingPaciente(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      if (editingPaciente) {
        const { error } = await supabase
          .from('clientes')
          .update({
            nombre: formData.nombre,
            telefono: formData.telefono,
            updated_at: new Date().toISOString(),
          })
          .eq('id_cliente', editingPaciente.id_cliente);

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('clientes')
          .insert([
            {
              nombre: formData.nombre,
              telefono: formData.telefono,
              id_clinica: clinicId,
            },
          ]);

        if (error) throw error;
      }

      await cargarPacientes(false);
      handleCloseModal();
    } catch (error) {
      console.error('Error al guardar paciente:', error);
      alert('Error al guardar el paciente. Por favor, intenta de nuevo.');
    }
  };

  const formatearFecha = (fecha: string) => {
    if (!fecha) return '—';
    return new Date(fecha).toLocaleDateString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  };

  if (loading) {
    return (
      <div className="space-y-3 animate-pulse max-w-[1600px] mx-auto">
        <div className="h-9 w-44 bg-slate-200/80 rounded-xl" />
        <div className="h-14 bg-white rounded-2xl border border-gray-200/80" />
        <div className="h-80 bg-white rounded-2xl border border-gray-200/80" />
      </div>
    );
  }

  return (
    <div className="space-y-3 sm:space-y-5 max-w-[1600px] mx-auto">
      {/* Cabecera compacta */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900">Pacientes</h1>
          <p className="text-xs sm:text-sm text-gray-500 hidden sm:block mt-0.5">
            Directorio clínico con acceso directo a Ficha 360°, historial y facturas
          </p>
        </div>
        <span className="text-xs font-semibold text-gray-500 bg-white border border-gray-200/80 px-2.5 py-1 rounded-full">
          {filteredPacientes.length} {filteredPacientes.length === 1 ? 'paciente' : 'pacientes'}
        </span>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200/90 p-3 sm:p-5">
        {/* Buscador + botón Nuevo en una sola fila en móvil */}
        <div className="flex items-center gap-2 sm:gap-3 mb-3 sm:mb-5">
          <div className="flex-1 relative">
            <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-base"></i>
            <input
              type="search"
              placeholder="Buscar nombre o teléfono..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full h-11 pl-9 pr-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-sky-500 focus:border-transparent text-sm"
            />
          </div>

          <button
            type="button"
            onClick={() => handleOpenModal()}
            className="h-11 px-3.5 sm:px-5 bg-sky-600 text-white rounded-xl hover:bg-sky-700 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer font-semibold text-sm flex-shrink-0 shadow-2xs"
          >
            <i className="ri-add-line text-lg"></i>
            <span>Nuevo</span>
            <span className="hidden sm:inline">Paciente</span>
          </button>
        </div>

        {/* Vista de tabla para desktop */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-200">
                <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wider text-gray-500">Paciente</th>
                <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wider text-gray-500">Teléfono</th>
                <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wider text-gray-500">Registro</th>
                <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wider text-gray-500">Actualizado</th>
                <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wider text-gray-500">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {paginatedPacientes.map((paciente) => {
                const { wa, tel } = buildContactUrls(paciente.telefono);
                return (
                  <tr key={paciente.id_cliente} className="border-b border-gray-100 hover:bg-slate-50 transition-colors">
                    <td className="py-3.5 px-4 cursor-pointer" onClick={() => setSelectedPatient360(paciente)}>
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center font-bold text-sm border border-teal-200">
                          {paciente.nombre ? paciente.nombre.charAt(0).toUpperCase() : 'P'}
                        </div>
                        <div>
                          <div className="font-bold text-gray-900 text-sm hover:text-teal-600 transition-colors flex items-center gap-1.5">
                            <span>{paciente.nombre}</span>
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-teal-100 text-teal-800">
                              Ficha 360°
                            </span>
                          </div>
                          <div className="text-xs text-gray-400">ID #{paciente.id_cliente}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="text-sm font-medium text-gray-900">{paciente.telefono}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="text-sm text-gray-600">{formatearFecha(paciente.created_at)}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="text-sm text-gray-600">{formatearFecha(paciente.updated_at)}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedPatient360(paciente)}
                          className="px-2.5 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                        >
                          <i className="ri-user-heart-line text-sm text-teal-600"></i>
                          <span>Ficha 360°</span>
                        </button>
                        {wa && (
                          <a
                            href={wa}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-9 h-9 flex items-center justify-center text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                            title="WhatsApp"
                          >
                            <i className="ri-whatsapp-line text-lg"></i>
                          </a>
                        )}
                        {tel && (
                          <a
                            href={tel}
                            className="w-9 h-9 flex items-center justify-center text-sky-600 hover:bg-sky-50 rounded-lg transition-colors"
                            title="Llamar"
                          >
                            <i className="ri-phone-line text-lg"></i>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenModal(paciente)}
                          className="w-9 h-9 flex items-center justify-center text-gray-500 hover:text-sky-600 hover:bg-sky-50 rounded-lg transition-colors cursor-pointer"
                          title="Editar datos"
                        >
                          <i className="ri-edit-line text-lg"></i>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Vista de tarjetas ergonómicas para móvil */}
        <div className="md:hidden space-y-2.5">
          {paginatedPacientes.map((paciente) => {
            const { wa, tel } = buildContactUrls(paciente.telefono);
            return (
              <div
                key={paciente.id_cliente}
                className="cv-auto bg-white border border-gray-200/90 rounded-2xl p-3.5 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedPatient360(paciente)}
                    className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 border border-teal-200/80 flex items-center justify-center font-bold text-sm flex-shrink-0 cursor-pointer"
                  >
                    {paciente.nombre ? paciente.nombre.charAt(0).toUpperCase() : 'P'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPatient360(paciente)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <h3 className="font-semibold text-gray-900 text-sm truncate">
                      {paciente.nombre}
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5 truncate">
                      {paciente.telefono || 'Sin teléfono'} · Alta {formatearFecha(paciente.created_at)}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenModal(paciente)}
                    className="w-10 h-10 flex items-center justify-center text-gray-500 hover:text-sky-600 hover:bg-sky-50 rounded-xl transition-colors cursor-pointer flex-shrink-0"
                    title="Editar contacto"
                    aria-label="Editar contacto"
                  >
                    <i className="ri-edit-line text-lg"></i>
                  </button>
                </div>

                <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedPatient360(paciente)}
                    className="flex-1 h-10 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <i className="ri-user-heart-line text-sm"></i>
                    <span>Ficha 360°</span>
                  </button>
                  {wa && (
                    <a
                      href={wa}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/80 flex items-center justify-center flex-shrink-0"
                      aria-label="Escribir por WhatsApp"
                    >
                      <i className="ri-whatsapp-line text-lg"></i>
                    </a>
                  )}
                  {tel && (
                    <a
                      href={tel}
                      className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 border border-sky-200/80 flex items-center justify-center flex-shrink-0"
                      aria-label="Llamar por teléfono"
                    >
                      <i className="ri-phone-line text-lg"></i>
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {paginatedPacientes.length === 0 && (
          <div className="text-center py-10">
            <i className="ri-user-search-line text-5xl text-gray-300 mb-3 block"></i>
            <p className="text-gray-600 text-sm font-medium">No se encontraron pacientes</p>
            <p className="text-gray-400 text-xs mt-1">
              {searchTerm ? 'Prueba con otro nombre o teléfono' : 'Añade tu primer paciente con el botón Nuevo'}
            </p>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between mt-4 pt-4 border-t border-gray-100">
            <button
              type="button"
              onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
              disabled={currentPage === 1}
              className="h-10 px-3.5 text-xs sm:text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1"
            >
              <i className="ri-arrow-left-s-line"></i>
              <span>Anterior</span>
            </button>

            <div className="text-xs sm:text-sm text-gray-600 font-medium">
              {currentPage} / {totalPages}
            </div>

            <button
              type="button"
              onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
              disabled={currentPage === totalPages}
              className="h-10 px-3.5 text-xs sm:text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1"
            >
              <span>Siguiente</span>
              <i className="ri-arrow-right-s-line"></i>
            </button>
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-50 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-xl max-w-lg w-full max-h-[90dvh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-gray-100 px-5 py-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-gray-900">
                {editingPaciente ? 'Editar Paciente' : 'Nuevo Paciente'}
              </h2>
              <button
                type="button"
                onClick={handleCloseModal}
                className="w-9 h-9 flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer"
              >
                <i className="ri-close-line text-xl"></i>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
                  Nombre completo <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.nombre}
                  onChange={(e) => setFormData({ ...formData, nombre: e.target.value })}
                  className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-sky-500 focus:border-transparent text-sm min-h-[44px]"
                  placeholder="Ej.: María García López"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
                  Teléfono (WhatsApp) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="tel"
                  required
                  value={formData.telefono}
                  onChange={(e) => setFormData({ ...formData, telefono: e.target.value })}
                  className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-sky-500 focus:border-transparent text-sm min-h-[44px]"
                  placeholder="+34 600 000 000"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2.5 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors cursor-pointer min-h-[44px]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-sky-600 rounded-xl hover:bg-sky-700 transition-colors cursor-pointer min-h-[44px]"
                >
                  {editingPaciente ? 'Guardar cambios' : 'Crear paciente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedPatient360 && (
        <Patient360Drawer
          patient={selectedPatient360}
          onClose={() => setSelectedPatient360(null)}
          onPatientUpdated={() => cargarPacientes(false)}
        />
      )}
    </div>
  );
}
