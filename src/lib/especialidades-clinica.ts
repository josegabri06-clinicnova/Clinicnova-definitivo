/**
 * Motor Multi-Especialidad de ClinicNova.
 * Permite adaptar en tiempo real el bot de WhatsApp, el Portal del Paciente,
 * la Ficha 360°, los Presupuestos/Bonos y el alta de clínicas a cualquier vertical sanitaria
 * sin necesidad de migraciones SQL (persistido en clinicas.horario_atencion.tipo_clinica).
 */

export type TipoClinicaId =
  | "dental"
  | "fisioterapia_policlinica"
  | "estetica"
  | "medicina_general";

export interface ClinicTreatment {
  id: string;
  title: string;
  fullTitle: string;
  durationMinutes: number;
  description: string;
}

export interface ClinicRoleOption {
  value: string;
  label: string;
}

export interface PerfilTipoClinica {
  id: TipoClinicaId;
  label: string;
  shortLabel: string;
  emoji: string;
  footerLabel: string;
  defaultClinicFallbackName: string;
  defaultSpecialty: string;
  defaultClinicalMode: "dental" | "estetica";
  defaultDurationMinutes: number;
  followUpHealthText: string;
  defaultDocumentTitle: string;
  placeholderClinicName: string;
  placeholderSpecialty: string;
  treatments: ClinicTreatment[];
  budgetSuggestions: string[];
  roles: ClinicRoleOption[];
  especialidadesSugeridas: string[];
}

export const PERFILES_TIPO_CLINICA: Record<TipoClinicaId, PerfilTipoClinica> = {
  fisioterapia_policlinica: {
    id: "fisioterapia_policlinica",
    label: "Fisioterapia, Rehabilitación y Policlínica",
    shortLabel: "Fisioterapia / Policlínica",
    emoji: "🩺",
    footerLabel: "Salud y Rehabilitación",
    defaultClinicFallbackName: "Clínica Médica y Fisioterapia",
    defaultSpecialty: "Fisioterapia Avanzada",
    defaultClinicalMode: "estetica",
    defaultDurationMinutes: 45,
    followUpHealthText: "garantizar tu óptima recuperación y evolución física",
    defaultDocumentTitle: "Informe / Bono de Rehabilitación",
    placeholderClinicName: "Ej: Clínica Verae — Fisioterapia y Salud",
    placeholderSpecialty: "Ej: Fisioterapia Avanzada, Médico Rehabilitador, Podología...",
    treatments: [
      {
        id: "valoracion",
        title: "🔍 Primera valoración",
        fullTitle: "🔍 Primera valoración y diagnóstico (45 min)",
        durationMinutes: 45,
        description: "Evaluación clínica inicial y plan terapéutico",
      },
      {
        id: "fisioterapia",
        title: "💪 Fisioterapia avanzada",
        fullTitle: "💪 Sesión de Fisioterapia Avanzada (45 min)",
        durationMinutes: 45,
        description: "Terapia manual, ondas de choque, diatermia o rehab",
      },
      {
        id: "rehabilitador",
        title: "🩺 Médico rehabilitador",
        fullTitle: "🩺 Consulta Médico Rehabilitador / Ecografía (30 min)",
        durationMinutes: 30,
        description: "Valoración médica, eco musculoesquelética o infiltración",
      },
      {
        id: "podologia",
        title: "🦶 Podología / Pisada",
        fullTitle: "🦶 Podología y Estudio de la Pisada (45 min)",
        durationMinutes: 45,
        description: "Estudio biomecánico, plantillas o quiropodia",
      },
      {
        id: "nutricion",
        title: "🥗 Nutrición clínica",
        fullTitle: "🥗 Consulta de Nutrición Clínica / Deportiva (45 min)",
        durationMinutes: 45,
        description: "Plan nutricional personalizado y antropometría",
      },
      {
        id: "psicologia",
        title: "🧠 Psicología / Medicina",
        fullTitle: "🧠 Consulta Psicología o Medicina de Familia (45 min)",
        durationMinutes: 45,
        description: "Atención psicológica o consulta médica general",
      },
      {
        id: "otro",
        title: "✏️ Otra consulta",
        fullTitle: "✏️ Otra consulta o seguimiento (30 min)",
        durationMinutes: 30,
        description: "Revisión de evolución o consulta personalizada",
      },
    ],
    budgetSuggestions: [
      "Primera valoración y diagnóstico clínico",
      "Sesión Fisioterapia Avanzada (terapia manual + tecnología)",
      "Bono 5 sesiones Fisioterapia / Rehabilitación",
      "Bono 10 sesiones Fisioterapia / Rehabilitación",
      "Sesión Ondas de Choque / Diatermia / Magnetoterapia",
      "Consulta Médico Rehabilitador + Ecografía musculoesquelética",
      "Infiltración ecoguiada",
      "Estudio biomecánico de la pisada",
      "Plantillas personalizadas a medida",
      "Consulta Nutrición Clínica y Deportiva (inicial)",
      "Bono seguimiento Nutrición (4 sesiones)",
      "Sesión de Psicología",
      "Consulta Medicina de Familia",
    ],
    roles: [
      { value: "fisioterapeuta", label: "Fisioterapeuta" },
      { value: "medico_rehabilitador", label: "Médico Rehabilitador" },
      { value: "podologo", label: "Podólogo/a" },
      { value: "nutricionista", label: "Nutricionista" },
      { value: "psicologo", label: "Psicólogo/a" },
      { value: "medico", label: "Médico de Familia / Especialista" },
      { value: "recepcionista", label: "Recepcionista" },
      { value: "administrador", label: "Administrador" },
    ],
    especialidadesSugeridas: [
      "Fisioterapia Avanzada",
      "Médico Rehabilitador",
      "Podología",
      "Nutrición Clínica y Deportiva",
      "Psicología",
      "Medicina de Familia",
      "Osteopatía",
      "Readaptación Deportiva",
      "Suelo Pélvico",
      "Traumatología",
    ],
  },

  dental: {
    id: "dental",
    label: "Clínica Dental / Odontología",
    shortLabel: "Dental",
    emoji: "🦷",
    footerLabel: "Cuidado Dental",
    defaultClinicFallbackName: "Clínica Dental",
    defaultSpecialty: "Odontología General",
    defaultClinicalMode: "dental",
    defaultDurationMinutes: 30,
    followUpHealthText: "garantizar tu salud bucodental y asegurar que todo evolucione de forma óptima",
    defaultDocumentTitle: "Tratamiento Odontológico / Consulta",
    placeholderClinicName: "Ej: Clínica Dental Centro",
    placeholderSpecialty: "Ej: Odontología General, Ortodoncia, Implantología...",
    treatments: [
      {
        id: "revision",
        title: "🔍 Revisión inicial",
        fullTitle: "🔍 Revisión / Valoración inicial (30 min)",
        durationMinutes: 30,
        description: "Valoración y diagnóstico (30 min)",
      },
      {
        id: "limpieza",
        title: "✨ Limpieza dental",
        fullTitle: "✨ Limpieza dental / Higiene (30 min)",
        durationMinutes: 30,
        description: "Higiene y profilaxis (30 min)",
      },
      {
        id: "extraccion",
        title: "🦷 Extracción / Cirugía",
        fullTitle: "🦷 Extracción muela del juicio / Cirugía (1 hora)",
        durationMinutes: 60,
        description: "Muelas del juicio o cirugía (1h)",
      },
      {
        id: "empaste",
        title: "🛠️ Empaste dental",
        fullTitle: "🛠️ Empaste / Reconstrucción (1 hora)",
        durationMinutes: 60,
        description: "Reconstrucción y obturación (1h)",
      },
      {
        id: "endodoncia",
        title: "⚡ Endodoncia",
        fullTitle: "⚡ Endodoncia / Conducto (1 hora)",
        durationMinutes: 60,
        description: "Tratamiento de conductos (1h)",
      },
      {
        id: "implante",
        title: "🔩 Implante dental",
        fullTitle: "🔩 Implante dental / Prótesis (1 hora)",
        durationMinutes: 60,
        description: "Implante y prótesis fija (1h)",
      },
      {
        id: "otro",
        title: "✏️ Otro tratamiento",
        fullTitle: "✏️ Otro tratamiento (especificar)",
        durationMinutes: 30,
        description: "Consulta personalizada",
      },
    ],
    budgetSuggestions: [
      "Primera visita y diagnóstico",
      "Radiografía panorámica",
      "Limpieza dental / Higiene",
      "Empaste / Obturación",
      "Endodoncia unirradicular",
      "Endodoncia multirradicular",
      "Implante dental (cirugía)",
      "Corona sobre implante",
      "Corona de zirconio",
      "Extracción simple",
      "Extracción muela del juicio",
      "Ortodoncia invisible (tratamiento completo)",
      "Ortodoncia brackets",
      "Blanqueamiento dental",
      "Carilla de porcelana",
      "Férula de descarga",
      "Prótesis removible",
    ],
    roles: [
      { value: "dentista", label: "Dentista" },
      { value: "ortodoncista", label: "Ortodoncista" },
      { value: "implantologo", label: "Implantólogo" },
      { value: "higienista", label: "Higienista" },
      { value: "recepcionista", label: "Recepcionista" },
      { value: "administrador", label: "Administrador" },
    ],
    especialidadesSugeridas: [
      "Odontología General",
      "Ortodoncia",
      "Implantología y Cirugía",
      "Endodoncia",
      "Periodoncia",
      "Odontopediatría",
      "Estética Dental",
      "Higiene Bucodental",
    ],
  },

  estetica: {
    id: "estetica",
    label: "Medicina Estética y Dermatología",
    shortLabel: "Medicina Estética",
    emoji: "✨",
    footerLabel: "Medicina Estética",
    defaultClinicFallbackName: "Clínica Estética",
    defaultSpecialty: "Medicina Estética",
    defaultClinicalMode: "estetica",
    defaultDurationMinutes: 45,
    followUpHealthText: "mantener los resultados de tu tratamiento y cuidar tu piel",
    defaultDocumentTitle: "Plan de Tratamiento Estético",
    placeholderClinicName: "Ej: Clínica Estética Lumina",
    placeholderSpecialty: "Ej: Medicina Estética Facial, Dermatología, Láser...",
    treatments: [
      {
        id: "valoracion",
        title: "🔍 Valoración facial",
        fullTitle: "🔍 Valoración médico-estética inicial (30 min)",
        durationMinutes: 30,
        description: "Diagnóstico facial/corporal y plan personalizado",
      },
      {
        id: "neuromoduladores",
        title: "✨ Neuromoduladores",
        fullTitle: "✨ Tratamiento Neuromoduladores (30 min)",
        durationMinutes: 30,
        description: "Tercio superior y armonización facial",
      },
      {
        id: "acido_hialuronico",
        title: "💧 Ácido hialurónico",
        fullTitle: "💧 Relleno / Hidratación Ácido Hialurónico (45 min)",
        durationMinutes: 45,
        description: "Labios, pómulos, ojeras o hidratación profunda",
      },
      {
        id: "laser",
        title: "⚡ Láser / Dermatología",
        fullTitle: "⚡ Sesión Láser Médico / IPL (45 min)",
        durationMinutes: 45,
        description: "Manchas, rejuvenecimiento o depilación médica",
      },
      {
        id: "corporal",
        title: "🌿 Remodelación corporal",
        fullTitle: "🌿 Tratamiento Corporal / Mesoterapia (45 min)",
        durationMinutes: 45,
        description: "Radiofrecuencia, mesoterapia o drenaje",
      },
      {
        id: "revision",
        title: "🩺 Revisión / Retoque",
        fullTitle: "🩺 Revisión de control y seguimiento (20 min)",
        durationMinutes: 20,
        description: "Seguimiento post-tratamiento",
      },
      {
        id: "otro",
        title: "✏️ Otro tratamiento",
        fullTitle: "✏️ Otro tratamiento estético (30 min)",
        durationMinutes: 30,
        description: "Consulta personalizada",
      },
    ],
    budgetSuggestions: [
      "Valoración médico-estética y diagnóstico facial",
      "Neuromoduladores tercio superior",
      "Ácido hialurónico labial / perfilado",
      "Ácido hialurónico ojeras / pómulos",
      "Bioestimulación de colágeno",
      "Peeling químico médico",
      "Sesión Láser IPL / Rejuvenecimiento",
      "Bono 4 sesiones Mesoterapia facial / corporal",
      "Tratamiento capilar PRP",
    ],
    roles: [
      { value: "medico_estetico", label: "Médico Estético" },
      { value: "dermatologo", label: "Dermatólogo/a" },
      { value: "enfermeria", label: "Enfermería Estética" },
      { value: "auxiliar", label: "Auxiliar / Técnico Láser" },
      { value: "recepcionista", label: "Recepcionista" },
      { value: "administrador", label: "Administrador" },
    ],
    especialidadesSugeridas: [
      "Medicina Estética Facial",
      "Medicina Estética Corporal",
      "Dermatología",
      "Medicina Capilar",
      "Láser Médico",
      "Enfermería Estética",
      "Nutrición Estética",
    ],
  },

  medicina_general: {
    id: "medicina_general",
    label: "Centro Médico / Especialidades",
    shortLabel: "Centro Médico",
    emoji: "🩺",
    footerLabel: "Atención Médica",
    defaultClinicFallbackName: "Centro Médico",
    defaultSpecialty: "Medicina General",
    defaultClinicalMode: "estetica",
    defaultDurationMinutes: 30,
    followUpHealthText: "hacer seguimiento a tu salud y comprobar que todo evoluciona bien",
    defaultDocumentTitle: "Informe Médico / Consulta",
    placeholderClinicName: "Ej: Centro Médico Salud+",
    placeholderSpecialty: "Ej: Medicina General, Traumatología, Cardiología...",
    treatments: [
      {
        id: "primera_consulta",
        title: "🩺 Primera consulta",
        fullTitle: "🩺 Primera consulta médica (30 min)",
        durationMinutes: 30,
        description: "Valoración clínica completa y diagnóstico",
      },
      {
        id: "seguimiento",
        title: "📋 Revisión / Resultados",
        fullTitle: "📋 Revisión y lectura de resultados (20 min)",
        durationMinutes: 20,
        description: "Control evolutivo y analíticas",
      },
      {
        id: "especialista",
        title: "👨‍⚕️ Consulta especialista",
        fullTitle: "👨‍⚕️ Consulta de especialidad médica (30 min)",
        durationMinutes: 30,
        description: "Atención médica especializada",
      },
      {
        id: "pruebas",
        title: "🔬 Prueba diagnóstica",
        fullTitle: "🔬 Ecografía / Prueba diagnóstica (30 min)",
        durationMinutes: 30,
        description: "Exploración o prueba complementaria",
      },
      {
        id: "enfermeria",
        title: "💉 Enfermería / Curas",
        fullTitle: "💉 Enfermería, curas o analítica (20 min)",
        durationMinutes: 20,
        description: "Inyectables, curas o extracción",
      },
      {
        id: "otro",
        title: "✏️ Otra consulta",
        fullTitle: "✏️ Otra consulta (30 min)",
        durationMinutes: 30,
        description: "Consulta personalizada",
      },
    ],
    budgetSuggestions: [
      "Primera consulta médica",
      "Consulta de revisión / seguimiento",
      "Consulta de especialidad",
      "Ecografía diagnóstica",
      "Chequeo médico completo",
      "Certificado médico oficial",
      "Sesión de enfermería / curas",
    ],
    roles: [
      { value: "medico", label: "Médico / Especialista" },
      { value: "enfermeria", label: "Enfermero/a" },
      { value: "fisioterapeuta", label: "Fisioterapeuta" },
      { value: "psicologo", label: "Psicólogo/a" },
      { value: "recepcionista", label: "Recepcionista" },
      { value: "administrador", label: "Administrador" },
    ],
    especialidadesSugeridas: [
      "Medicina General",
      "Medicina de Familia",
      "Traumatología",
      "Cardiología",
      "Pediatría",
      "Ginecología",
      "Psicología",
      "Enfermería",
      "Fisioterapia",
      "Nutrición",
    ],
  },
};

export const LISTA_TIPOS_CLINICA: PerfilTipoClinica[] = [
  PERFILES_TIPO_CLINICA.fisioterapia_policlinica,
  PERFILES_TIPO_CLINICA.dental,
  PERFILES_TIPO_CLINICA.estetica,
  PERFILES_TIPO_CLINICA.medicina_general,
];

export const TODOS_LOS_ROLES_CLINICA: ClinicRoleOption[] = [
  { value: "fisioterapeuta", label: "Fisioterapeuta" },
  { value: "medico_rehabilitador", label: "Médico Rehabilitador" },
  { value: "podologo", label: "Podólogo/a" },
  { value: "nutricionista", label: "Nutricionista" },
  { value: "psicologo", label: "Psicólogo/a" },
  { value: "medico", label: "Médico / Especialista" },
  { value: "medico_estetico", label: "Médico Estético" },
  { value: "dermatologo", label: "Dermatólogo/a" },
  { value: "enfermeria", label: "Enfermería" },
  { value: "dentista", label: "Dentista" },
  { value: "ortodoncista", label: "Ortodoncista" },
  { value: "implantologo", label: "Implantólogo" },
  { value: "higienista", label: "Higienista" },
  { value: "recepcionista", label: "Recepcionista" },
  { value: "administrador", label: "Administrador" },
];

export function esTipoClinicaValido(val: unknown): val is TipoClinicaId {
  return (
    val === "dental" ||
    val === "fisioterapia_policlinica" ||
    val === "estetica" ||
    val === "medicina_general"
  );
}

/**
 * Resuelve el tipo de clínica a partir de clinica.horario_atencion.tipo_clinica
 * o lo infiere inteligentemente si aún no se ha guardado explícitamente.
 */
export function resolverTipoClinica(clinica?: any): TipoClinicaId {
  if (!clinica) return "dental";

  // 1. Valor directo o dentro de horario_atencion JSON
  if (esTipoClinicaValido(clinica.tipo_clinica)) return clinica.tipo_clinica;
  const horario = clinica.horario_atencion;
  if (horario && typeof horario === "object" && esTipoClinicaValido(horario.tipo_clinica)) {
    return horario.tipo_clinica;
  }

  // 2. Inferencia por nombre o descripción si la clínica aún no configuró tipo_clinica
  const texto = `${clinica.nombre_clinica || ""} ${clinica.descripcion || ""}`.toLowerCase();
  if (/(fisio|rehab|verae|policl|podolog|osteopat|nutric|psicolog|traumat)/.test(texto)) {
    return "fisioterapia_policlinica";
  }
  if (/(estetic|estétic|dermat|capilar|láser|laser|belleza)/.test(texto)) {
    return "estetica";
  }
  if (/(dental|odont|buco|ortodon|implante|sonrisa)/.test(texto)) {
    return "dental";
  }
  if (/(médic|medic|salud|centro clínico)/.test(texto)) {
    return "medicina_general";
  }

  return "dental";
}

export function obtenerPerfilClinica(clinica?: any): PerfilTipoClinica {
  return PERFILES_TIPO_CLINICA[resolverTipoClinica(clinica)];
}

export function obtenerEmojiClinica(clinica?: any): string {
  return obtenerPerfilClinica(clinica).emoji;
}

export function obtenerTratamientosClinica(clinica?: any): ClinicTreatment[] {
  const horario = clinica?.horario_atencion;
  if (
    horario &&
    typeof horario === "object" &&
    Array.isArray(horario.tratamientos_catalogo) &&
    horario.tratamientos_catalogo.length > 0
  ) {
    const validos = horario.tratamientos_catalogo
      .filter((t: any) => t && typeof t.title === "string" && t.title.trim())
      .map((t: any, idx: number) => ({
        id: String(t.id || `custom_${idx + 1}`),
        title: String(t.title).trim(),
        fullTitle: String(t.fullTitle || t.title).trim(),
        durationMinutes: Number(t.durationMinutes) > 0 ? Number(t.durationMinutes) : 30,
        description: String(t.description || "Consulta / tratamiento").trim(),
      }));
    if (validos.length > 0) return validos;
  }
  return obtenerPerfilClinica(clinica).treatments;
}

export function obtenerRolesPorTipo(tipo?: TipoClinicaId): ClinicRoleOption[] {
  if (tipo && PERFILES_TIPO_CLINICA[tipo]) {
    return PERFILES_TIPO_CLINICA[tipo].roles;
  }
  return TODOS_LOS_ROLES_CLINICA;
}

export function obtenerEspecialidadesPorTipo(tipo?: TipoClinicaId): string[] {
  const propias = tipo && PERFILES_TIPO_CLINICA[tipo]
    ? PERFILES_TIPO_CLINICA[tipo].especialidadesSugeridas
    : [];
  const todas = LISTA_TIPOS_CLINICA.flatMap((p) => p.especialidadesSugeridas);
  return Array.from(new Set([...propias, ...todas]));
}
