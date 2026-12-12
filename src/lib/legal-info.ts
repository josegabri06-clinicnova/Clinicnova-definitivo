/**
 * Datos legales del titular de ClinicNova y de sus textos legales.
 *
 * Un único sitio para todos los textos (aviso legal, privacidad, cookies, condiciones,
 * contrato de encargado y subencargados). Antes cada página tenía sus propios datos y
 * la fecha de "última actualización" cambiaba sola cada día.
 *
 * ⚠️ PENDIENTE DEL TITULAR: rellenar razón social, NIF y datos registrales (art. 10 LSSI-CE).
 * Mientras estén vacíos, las páginas lo indican como "pendiente" en lugar de inventarlos.
 */
export const LEGAL = {
  marca: "ClinicNova",
  /** Nombre y apellidos del autónomo o denominación social de la sociedad. */
  razonSocial: "",
  /** NIF / CIF. */
  nif: "",
  /** Domicilio completo (calle, número, CP, municipio). */
  domicilio: "Murcia, España",
  /** Datos de inscripción en el Registro Mercantil (solo sociedades). */
  registroMercantil: "",
  email: "xtechconsultantit@gmail.com",
  /** Buzón para ejercer derechos RGPD. Puede ser el mismo email. */
  emailPrivacidad: "xtechconsultantit@gmail.com",
  telefono: "+34 683 258 693",
  web: "https://clinic-nova.com",
  dominio: "clinic-nova.com",
  /** Delegado de Protección de Datos (si se designa). Vacío = no designado. */
  dpd: "",
  /** Juzgados para clientes profesionales. */
  fuero: "Murcia",
  /** Fecha de la versión vigente de los textos legales (actualízala al cambiar cualquiera). */
  fechaVersion: "10 de diciembre de 2026",
  version: "2026-12-10",
} as const;

/** Muestra el valor o un aviso visible de dato pendiente (nunca se inventa). */
export function datoLegal(valor: string, etiqueta = "pendiente de completar"): string {
  return valor && valor.trim() ? valor : `[${etiqueta}]`;
}

/** Nombre del titular para los textos: razón social si existe; si no, la marca. */
export function titular(): string {
  return LEGAL.razonSocial || LEGAL.marca;
}

export interface Subencargado {
  nombre: string;
  servicio: string;
  datos: string;
  ubicacion: string;
  garantias: string;
  opcional?: boolean;
  url: string;
}

/**
 * Subencargados del tratamiento (art. 28.2 y 28.4 RGPD).
 * Si se añade o sustituye uno, hay que avisar a las clínicas con 30 días de antelación
 * (cláusula 9 del contrato de encargado) y actualizar esta lista.
 */
export const SUBENCARGADOS: Subencargado[] = [
  {
    nombre: "Supabase, Inc.",
    servicio: "Base de datos, autenticación de usuarios y almacenamiento de archivos",
    datos: "Todos los datos de la plataforma (pacientes, citas, historial, facturas, usuarios)",
    ubicacion: "Servidores en la región del proyecto (UE); empresa con sede en EE. UU.",
    garantias: "Contrato de encargado (DPA) con cláusulas contractuales tipo de la Comisión Europea",
    url: "https://supabase.com/legal/dpa",
  },
  {
    nombre: "Vercel Inc.",
    servicio: "Alojamiento de la aplicación web y ejecución de las funciones del servidor",
    datos: "Datos en tránsito y registros técnicos (IP, fecha, ruta solicitada)",
    ubicacion: "Red global con funciones en la UE; empresa con sede en EE. UU.",
    garantias: "DPA, Marco de Privacidad de Datos UE-EE. UU. y cláusulas contractuales tipo",
    url: "https://vercel.com/legal/dpa",
  },
  {
    nombre: "Meta Platforms Ireland Ltd. (WhatsApp Business Cloud API)",
    servicio: "Envío y recepción de mensajes de WhatsApp entre la clínica y sus pacientes",
    datos: "Teléfono, nombre de perfil y contenido de los mensajes",
    ubicacion: "Irlanda (UE); posibles transferencias a EE. UU. dentro del grupo Meta",
    garantias: "Condiciones de tratamiento de datos de WhatsApp Business, Marco de Privacidad UE-EE. UU. y cláusulas contractuales tipo",
    url: "https://www.whatsapp.com/legal/business-data-processing-terms",
  },
  {
    nombre: "Google Ireland Ltd. / Google LLC (Google Calendar)",
    servicio: "Agenda de citas de la clínica",
    datos: "Nombre del paciente, teléfono, fecha, hora, profesional y motivo de la cita",
    ubicacion: "UE y EE. UU.",
    garantias: "Anexo de tratamiento de datos de Google Cloud / Workspace, Marco de Privacidad UE-EE. UU. y cláusulas contractuales tipo",
    url: "https://cloud.google.com/terms/data-processing-addendum",
  },
  {
    nombre: "Anthropic, PBC (asistente de IA)",
    servicio: "Generar respuestas a preguntas libres de los pacientes en WhatsApp. Solo si la clínica lo activa (desactivado por defecto)",
    datos: "Texto de la pregunta del paciente y datos públicos de la clínica (horarios, servicios). Nunca el historial clínico",
    ubicacion: "EE. UU.",
    garantias: "Condiciones comerciales con DPA y cláusulas contractuales tipo; los datos de la API no se usan para entrenar modelos",
    opcional: true,
    url: "https://www.anthropic.com/legal/commercial-terms",
  },
];
