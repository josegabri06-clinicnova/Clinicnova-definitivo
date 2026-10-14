import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabase';

interface Patient {
  id_cliente: number;
  nombre: string;
  telefono: string;
  id_clinica: number;
  created_at: string;
}

interface MedicalRecord {
  id: string;
  date: string;
  type: string;
  description: string;
  doctor: string;
}

export default function HistorialMedicoPage() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [showPatientList, setShowPatientList] = useState(false);
  const [medicalRecords, setMedicalRecords] = useState<MedicalRecord[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [loading, setLoading] = useState(true);

  const [newRecord, setNewRecord] = useState({
    type: 'Consulta General',
    description: '',
    doctor: ''
  });

  useEffect(() => {
    loadPatients();
  }, []);

  const loadPatients = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('clientes')
        .select('*')
        .order('nombre', { ascending: true });

      if (error) throw error;
      setPatients(data || []);
    } catch (error) {
      console.error('Error al cargar pacientes:', error);
    } finally {
      setLoading(false);
    }
  };

  const filteredPatients = patients.filter(patient =>
    patient.nombre.toLowerCase().includes(searchTerm.toLowerCase()) ||
    patient.telefono.includes(searchTerm)
  );

  const handleSelectPatient = (patient: Patient) => {
    setSelectedPatient(patient);
    setShowPatientList(false);
    setSearchTerm('');
    // Los registros médicos se mantienen en estado local ya que no hay tabla específica
    setMedicalRecords([]);
  };

  const handleAddRecord = () => {
    if (!newRecord.description || !newRecord.doctor) return;

    const record: MedicalRecord = {
      id: Date.now().toString(),
      date: new Date().toISOString(),
      type: newRecord.type,
      description: newRecord.description,
      doctor: newRecord.doctor
    };

    setMedicalRecords([record, ...medicalRecords]);
    setNewRecord({ type: 'Consulta General', description: '', doctor: '' });
    setShowAddModal(false);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-gray-900 mb-2">Historial Médico</h1>
        <p className="text-sm text-gray-600">Gestiona y consulta el historial médico de tus pacientes</p>
      </div>

      {/* Buscador de Pacientes */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mb-6">
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Buscar Paciente
        </label>
        <div className="relative">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setShowPatientList(true);
            }}
            onFocus={() => setShowPatientList(true)}
            placeholder="Buscar por nombre o teléfono..."
            className="w-full px-4 py-3 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-transparent"
          />
          <i className="ri-search-line absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 text-lg"></i>

          {/* Lista de Pacientes */}
          {showPatientList && searchTerm && (
            <div className="absolute z-10 w-full mt-2 bg-white border border-gray-200 rounded-lg shadow-lg max-h-80 overflow-y-auto">
              {loading ? (
                <div className="p-4 text-center text-gray-500">
                  <i className="ri-loader-4-line animate-spin text-xl"></i>
                  <p className="text-sm mt-2">Cargando pacientes...</p>
                </div>
              ) : filteredPatients.length > 0 ? (
                filteredPatients.map((patient) => (
                  <button
                    key={patient.id_cliente}
                    onClick={() => handleSelectPatient(patient)}
                    className="w-full px-4 py-3 text-left hover:bg-gray-50 border-b border-gray-100 last:border-b-0 transition-colors"
                  >
                    <div className="font-medium text-gray-900">{patient.nombre}</div>
                    <div className="text-sm text-gray-500">{patient.telefono}</div>
                  </button>
                ))
              ) : (
                <div className="p-4 text-center text-gray-500">
                  <i className="ri-user-search-line text-2xl mb-2"></i>
                  <p className="text-sm">No se encontraron pacientes</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Información del Paciente Seleccionado */}
      {selectedPatient ? (
        <>
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mb-6">
            <div className="flex items-start justify-between mb-4">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 bg-teal-100 rounded-full flex items-center justify-center">
                  <i className="ri-user-line text-2xl text-teal-600"></i>
                </div>
                <div>
                  <h2 className="text-xl font-semibold text-gray-900">{selectedPatient.nombre}</h2>
                  <p className="text-sm text-gray-600">ID: {selectedPatient.id_cliente}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedPatient(null)}
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                <i className="ri-close-line text-xl"></i>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-gray-100 rounded-lg flex items-center justify-center">
                  <i className="ri-phone-line text-gray-600"></i>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Teléfono</p>
                  <p className="text-sm font-medium text-gray-900">{selectedPatient.telefono}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-gray-100 rounded-lg flex items-center justify-center">
                  <i className="ri-calendar-line text-gray-600"></i>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Registrado</p>
                  <p className="text-sm font-medium text-gray-900">
                    {new Date(selectedPatient.created_at).toLocaleDateString('es-ES')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-gray-100 rounded-lg flex items-center justify-center">
                  <i className="ri-file-list-line text-gray-600"></i>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Registros</p>
                  <p className="text-sm font-medium text-gray-900">{medicalRecords.length}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Historial Médico */}
          <div className="bg-white rounded-lg shadow-sm border border-gray-200">
            <div className="p-6 border-b border-gray-200 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900">Historial Médico</h3>
              <button
                onClick={() => setShowAddModal(true)}
                className="px-4 py-2 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 transition-colors whitespace-nowrap flex items-center gap-2"
              >
                <i className="ri-add-line"></i>
                Agregar Registro
              </button>
            </div>

            <div className="p-6">
              {medicalRecords.length > 0 ? (
                <div className="space-y-4">
                  {medicalRecords.map((record) => (
                    <div key={record.id} className="border border-gray-200 rounded-lg p-4 hover:border-teal-300 transition-colors">
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-teal-100 rounded-lg flex items-center justify-center">
                            <i className="ri-file-text-line text-teal-600"></i>
                          </div>
                          <div>
                            <h4 className="font-medium text-gray-900">{record.type}</h4>
                            <p className="text-xs text-gray-500">
                              {new Date(record.date).toLocaleDateString('es-ES', {
                                year: 'numeric',
                                month: 'long',
                                day: 'numeric'
                              })}
                            </p>
                          </div>
                        </div>
                      </div>
                      <p className="text-sm text-gray-700 mb-2">{record.description}</p>
                      <div className="flex items-center gap-2 text-xs text-gray-500">
                        <i className="ri-user-line"></i>
                        <span>Dr. {record.doctor}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-12">
                  <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                    <i className="ri-file-list-line text-2xl text-gray-400"></i>
                  </div>
                  <h3 className="text-lg font-medium text-gray-900 mb-2">Sin registros médicos</h3>
                  <p className="text-sm text-gray-500 mb-4">
                    Este paciente aún no tiene registros médicos
                  </p>
                  <button
                    onClick={() => setShowAddModal(true)}
                    className="px-4 py-2 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 transition-colors whitespace-nowrap"
                  >
                    Agregar Primer Registro
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-12 text-center">
          <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <i className="ri-user-search-line text-3xl text-gray-400"></i>
          </div>
          <h3 className="text-lg font-medium text-gray-900 mb-2">Selecciona un paciente</h3>
          <p className="text-sm text-gray-500">
            Busca y selecciona un paciente para ver su historial médico
          </p>
        </div>
      )}

      {/* Modal Agregar Registro */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-200 flex items-center justify-between sticky top-0 bg-white">
              <h3 className="text-lg font-semibold text-gray-900">Agregar Registro Médico</h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                <i className="ri-close-line text-xl"></i>
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Tipo de Registro
                </label>
                <select
                  value={newRecord.type}
                  onChange={(e) => setNewRecord({ ...newRecord, type: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                >
                  <option>Consulta General</option>
                  <option>Diagnóstico</option>
                  <option>Tratamiento</option>
                  <option>Análisis</option>
                  <option>Cirugía</option>
                  <option>Seguimiento</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Descripción
                </label>
                <textarea
                  value={newRecord.description}
                  onChange={(e) => setNewRecord({ ...newRecord, description: e.target.value })}
                  rows={6}
                  placeholder="Describe el motivo de la consulta, diagnóstico, tratamiento..."
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-transparent resize-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Médico Responsable
                </label>
                <input
                  type="text"
                  value={newRecord.doctor}
                  onChange={(e) => setNewRecord({ ...newRecord, doctor: e.target.value })}
                  placeholder="Nombre del médico"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                />
              </div>
            </div>

            <div className="p-6 border-t border-gray-200 flex gap-3 justify-end">
              <button
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors whitespace-nowrap"
              >
                Cancelar
              </button>
              <button
                onClick={handleAddRecord}
                disabled={!newRecord.description || !newRecord.doctor}
                className="px-4 py-2 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Guardar Registro
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}