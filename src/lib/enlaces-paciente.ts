/**
 * Dominio de los enlaces que se mandan a los pacientes por WhatsApp (portal, presupuestos).
 * Debe ser siempre el dominio principal: es el que WhatsApp abre dentro de su propio
 * navegador. Otro dominio (www., *.vercel.app) hace que el enlace se abra en Safari/Chrome.
 */
export const BASE_ENLACES_PACIENTE = (process.env.PATIENT_LINKS_BASE_URL || "https://clinic-nova.com").replace(/\/$/, "");
