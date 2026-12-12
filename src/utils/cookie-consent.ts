/**
 * Consentimiento de cookies (art. 22.2 LSSI-CE y Guía de cookies de la AEPD, 2023).
 *
 * Hoy la web solo usa almacenamiento técnico, exento de consentimiento. Este módulo deja listo
 * el mecanismo para que cualquier herramienta de analítica o publicidad que se añada en el futuro
 * se cargue SOLO si el usuario lo ha aceptado: `if (hasConsent('analytics')) cargarAnalitica()`.
 */
export type CookieCategory = 'analytics' | 'marketing';

export interface CookiePrefs {
  analytics: boolean;
  marketing: boolean;
}

const KEY = 'cookie-consent';
const KEY_DATE = 'cookie-consent-date';
const KEY_PREFS = 'cookie-consent-prefs';
const KEY_VERSION = 'cookie-consent-version';
/** Sube este número si cambian las finalidades o los terceros: se vuelve a pedir el consentimiento. */
export const CONSENT_VERSION = '2026-12-10';
/** La AEPD admite conservar la decisión hasta 24 meses; usamos 12. */
const MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

/**
 * ¿Hay alguna herramienta opcional (analítica, píxel de publicidad, vídeo de terceros...) instalada?
 * Hoy NO: solo hay almacenamiento técnico, y la AEPD no exige banner en ese caso.
 * Ponlo a `true` el mismo día que añadas una (cargándola con `hasConsent`) y el banner aparecerá
 * automáticamente a todos los visitantes. Actualiza también la tabla de la política de cookies.
 */
export const OPTIONAL_TOOLS_ACTIVE = false;

export const CONSENT_EVENT = 'clinicnova:cookie-consent-changed';
export const OPEN_SETTINGS_EVENT = 'clinicnova:open-cookie-settings';

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Decisión vigente o null si hay que preguntar (sin decisión, caducada o de otra versión). */
export function getConsent(): CookiePrefs | null {
  const s = storage();
  if (!s) return null;
  try {
    const decision = s.getItem(KEY);
    const date = Number(new Date(s.getItem(KEY_DATE) || '').getTime());
    if (!decision || !date || Date.now() - date > MAX_AGE_MS) return null;
    if (s.getItem(KEY_VERSION) !== CONSENT_VERSION) return null;
    const prefs = JSON.parse(s.getItem(KEY_PREFS) || '{}');
    return { analytics: prefs.analytics === true, marketing: prefs.marketing === true };
  } catch {
    return null;
  }
}

export function hasConsent(category: CookieCategory): boolean {
  return getConsent()?.[category] === true;
}

export function saveConsent(prefs: CookiePrefs) {
  const s = storage();
  if (!s) return;
  const decision = prefs.analytics && prefs.marketing ? 'accepted' : !prefs.analytics && !prefs.marketing ? 'rejected' : 'custom';
  s.setItem(KEY, decision);
  s.setItem(KEY_DATE, new Date().toISOString());
  s.setItem(KEY_PREFS, JSON.stringify(prefs));
  s.setItem(KEY_VERSION, CONSENT_VERSION);
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: prefs }));
}

/** Abre el panel de configuración (enlace "Configurar cookies" del pie y de la política). */
export function openCookieSettings() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT));
}
