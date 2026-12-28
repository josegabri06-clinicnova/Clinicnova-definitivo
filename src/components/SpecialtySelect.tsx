import { useEffect, useState } from 'react';
import {
  obtenerPerfilClinica,
  TipoClinicaId,
} from '@/lib/especialidades-clinica';

const CUSTOM_OPTION = '__otra__';

interface SpecialtySelectProps {
  tipoClinica?: TipoClinicaId;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
  allowCustom?: boolean;
}

/**
 * Selector inteligente de especialidad adaptado automáticamente al tipo de clínica.
 * - Muestra en 1 clic solo las especialidades de la vertical activa (Fisioterapia/Policlínica,
 *   Dental, Estética o Centro Médico), sin obligar a escribir.
 * - Si el usuario elige "Otra especialidad...", despliega un campo de texto opcional.
 */
export default function SpecialtySelect({
  tipoClinica,
  value,
  onChange,
  disabled = false,
  compact = false,
  className = '',
  allowCustom = true,
}: SpecialtySelectProps) {
  const perfil = obtenerPerfilClinica({ tipo_clinica: tipoClinica || 'fisioterapia_policlinica' });
  const opciones = perfil.especialidadesSugeridas;

  const trimmed = (value || '').trim();
  const isInPreset = opciones.some((op) => op.toLowerCase() === trimmed.toLowerCase());
  const normalizedMatch =
    opciones.find((op) => op.toLowerCase() === trimmed.toLowerCase()) || '';

  const [customMode, setCustomMode] = useState(false);

  // Si el valor cambia desde fuera a una opción del catálogo, salir del modo personalizado
  useEffect(() => {
    if (isInPreset && customMode) {
      setCustomMode(false);
    }
  }, [isInPreset, customMode]);

  const selectValue = customMode
    ? CUSTOM_OPTION
    : isInPreset
      ? normalizedMatch
      : trimmed || opciones[0] || '';

  const handleSelectChange = (next: string) => {
    if (next === CUSTOM_OPTION) {
      setCustomMode(true);
      return;
    }
    setCustomMode(false);
    onChange(next);
  };

  if (compact) {
    return (
      <select
        value={isInPreset ? normalizedMatch : trimmed || opciones[0] || ''}
        disabled={disabled}
        onChange={(e) => handleSelectChange(e.target.value)}
        aria-label="Cambiar especialidad"
        title="Cambiar especialidad en 1 clic"
        className={`max-w-full rounded-lg border border-teal-200/80 bg-teal-50/60 hover:bg-teal-50 text-teal-800 text-xs font-semibold px-2 py-1 pr-6 focus:outline-none focus:ring-2 focus:ring-teal-500 cursor-pointer disabled:opacity-60 transition-colors ${className}`}
      >
        {!isInPreset && trimmed && (
          <option value={trimmed}>{trimmed} (actual)</option>
        )}
        {opciones.map((esp) => (
          <option key={esp} value={esp}>
            {esp}
          </option>
        ))}
      </select>
    );
  }

  return (
    <div className="space-y-2">
      <select
        value={selectValue}
        disabled={disabled}
        onChange={(e) => handleSelectChange(e.target.value)}
        className={`w-full px-3.5 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-sm bg-white text-gray-900 min-h-[44px] cursor-pointer disabled:opacity-60 ${className}`}
      >
        {!isInPreset && trimmed && !customMode && (
          <option value={trimmed}>{trimmed} (actual)</option>
        )}
        {opciones.map((esp) => (
          <option key={esp} value={esp}>
            {esp}
          </option>
        ))}
        {allowCustom && <option value={CUSTOM_OPTION}>✏️ Otra especialidad...</option>}
      </select>

      {allowCustom && customMode && (
        <div className="flex gap-2">
          <input
            type="text"
            value={value}
            disabled={disabled}
            autoFocus
            onChange={(e) => onChange(e.target.value)}
            placeholder={perfil.placeholderSpecialty}
            className="flex-1 px-3.5 py-2 border border-teal-300 rounded-xl focus:ring-2 focus:ring-teal-500 text-sm bg-white text-gray-900"
          />
          <button
            type="button"
            onClick={() => {
              setCustomMode(false);
              if (!trimmed) onChange(opciones[0] || '');
            }}
            className="px-3 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer shrink-0"
          >
            Lista
          </button>
        </div>
      )}
    </div>
  );
}
