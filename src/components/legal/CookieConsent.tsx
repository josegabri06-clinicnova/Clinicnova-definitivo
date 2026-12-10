import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { getConsent, saveConsent, OPEN_SETTINGS_EVENT, OPTIONAL_TOOLS_ACTIVE, type CookiePrefs } from '../../utils/cookie-consent';

/**
 * Banner de cookies conforme a la Guía de la AEPD (2023):
 * - "Aceptar", "Rechazar" y "Configurar" en la primera capa, con el mismo peso visual.
 * - Nada opcional activado por defecto; seguir navegando NO es aceptar.
 * - Se puede cambiar la decisión en cualquier momento (pie de página y política de cookies).
 * Solo se abre solo si OPTIONAL_TOOLS_ACTIVE es true (hoy no hay cookies opcionales); siempre se puede abrir
 * desde "Configurar cookies". No se muestra en el panel interno (/admin) ni en los enlaces de pacientes, que solo usan almacenamiento técnico.
 */
export default function CookieConsent() {
  const { pathname } = useLocation();
  const hiddenRoute =
    pathname.startsWith('/admin') || pathname.startsWith('/citas/portal') || pathname.startsWith('/presupuesto/');
  // La app solo se monta en el navegador, así que se puede leer la decisión guardada al iniciar.
  const [open, setOpen] = useState(() => OPTIONAL_TOOLS_ACTIVE && !hiddenRoute && !getConsent());
  const [settings, setSettings] = useState(false);
  const [prefs, setPrefs] = useState<CookiePrefs>({ analytics: false, marketing: false });

  useEffect(() => {
    const onOpen = () => {
      setPrefs(getConsent() || { analytics: false, marketing: false });
      setSettings(true);
      setOpen(true);
    };
    window.addEventListener(OPEN_SETTINGS_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, onOpen);
  }, []);

  if (!open) return null;

  const decide = (p: CookiePrefs) => {
    saveConsent(p);
    setOpen(false);
    setSettings(false);
  };

  const btn = 'flex-1 min-w-[120px] px-4 py-2.5 rounded-lg text-sm font-semibold border transition-colors cursor-pointer';
  const btnStyle = `${btn} bg-[#0A0F1A] text-white border-[#0A0F1A] hover:bg-[#1F2937]`;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="cookie-title"
      className="fixed bottom-0 inset-x-0 z-[9999] p-4 sm:p-6 pointer-events-none"
    >
      <div className="pointer-events-auto max-w-3xl mx-auto bg-white text-[#374151] rounded-2xl shadow-2xl border border-[#E5E7EB] p-5 sm:p-6">
        <h2 id="cookie-title" className="text-base font-bold text-[#0A0F1A] mb-2">Tu privacidad en ClinicNova</h2>
        {!settings ? (
          <p className="text-sm leading-relaxed mb-4">
            Usamos almacenamiento técnico imprescindible para que la web funcione. Con tu permiso, también
            podríamos usar cookies de análisis y de publicidad. Puedes aceptarlas, rechazarlas o elegir cuáles
            permites, y cambiar de opinión cuando quieras. Más información en la{' '}
            <Link to="/politica-de-cookies" className="text-[#2563EB] underline">política de cookies</Link>.
          </p>
        ) : (
          <div className="space-y-3 mb-4 text-sm">
            <label className="flex items-start gap-3 p-3 rounded-lg bg-[#F9FAFB]">
              <input type="checkbox" checked disabled className="mt-1" />
              <span><strong>Técnicas (siempre activas).</strong> Guardan tu decisión sobre cookies y la sesión del panel de la clínica.</span>
            </label>
            <label className="flex items-start gap-3 p-3 rounded-lg bg-[#F9FAFB] cursor-pointer">
              <input
                type="checkbox"
                className="mt-1"
                checked={prefs.analytics}
                onChange={(e) => setPrefs({ ...prefs, analytics: e.target.checked })}
              />
              <span><strong>Análisis.</strong> Medir visitas para mejorar la web. Ahora mismo no usamos ninguna.</span>
            </label>
            <label className="flex items-start gap-3 p-3 rounded-lg bg-[#F9FAFB] cursor-pointer">
              <input
                type="checkbox"
                className="mt-1"
                checked={prefs.marketing}
                onChange={(e) => setPrefs({ ...prefs, marketing: e.target.checked })}
              />
              <span><strong>Publicidad.</strong> Medir campañas en redes. Ahora mismo no usamos ninguna.</span>
            </label>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnStyle} onClick={() => decide({ analytics: false, marketing: false })}>
            Rechazar
          </button>
          {settings ? (
            <button type="button" className={btnStyle} onClick={() => decide(prefs)}>
              Guardar selección
            </button>
          ) : (
            <button type="button" className={btnStyle} onClick={() => setSettings(true)}>
              Configurar
            </button>
          )}
          <button type="button" className={btnStyle} onClick={() => decide({ analytics: true, marketing: true })}>
            Aceptar
          </button>
        </div>
      </div>
    </div>
  );
}
