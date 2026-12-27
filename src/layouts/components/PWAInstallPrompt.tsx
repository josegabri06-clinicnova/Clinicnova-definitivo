import { useState, useEffect } from 'react';

interface PWAInstallPromptProps {
  forceShow?: boolean;
  onClose?: () => void;
}

export default function PWAInstallPrompt({ forceShow = false, onClose }: PWAInstallPromptProps) {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isIOS, setIsIOS] = useState(false);
  const [isMacSafari, setIsMacSafari] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const isRunningStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true ||
      document.referrer.includes('android-app://');

    setIsStandalone(isRunningStandalone);

    const ua = window.navigator.userAgent;
    const uaLower = ua.toLowerCase();
    const isIosDevice =
      /iphone|ipad|ipod/.test(uaLower) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    setIsIOS(isIosDevice);

    const isSafariOnMac =
      !isIosDevice &&
      /macintosh|mac os x/i.test(ua) &&
      /safari/i.test(ua) &&
      !/chrome|chromium|crios|edg|opr|firefox/i.test(ua);
    setIsMacSafari(isSafariOnMac);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      const dismissed = localStorage.getItem('clinicnova_pwa_dismissed');
      if (!dismissed && !isRunningStandalone) {
        setIsOpen(true);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);

    if (forceShow && !isRunningStandalone) {
      setIsOpen(true);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, [forceShow]);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    setIsOpen(false);
    if (onClose) onClose();
  };

  const handleDismiss = () => {
    setIsOpen(false);
    localStorage.setItem('clinicnova_pwa_dismissed', 'true');
    if (onClose) onClose();
  };

  if (!isOpen || isStandalone) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs"
      onClick={handleDismiss}
    >
      <div
        className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-gray-100 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera con Logo Oficial ClinicNova */}
        <div className="p-5 bg-gradient-to-br from-sky-50 via-white to-blue-50/60 border-b border-gray-100 flex items-start justify-between">
          <div className="flex items-center gap-3.5">
            <img
              src="/icons/icon-192x192.png?v=20261227"
              alt="ClinicNova"
              className="w-14 h-14 rounded-2xl shadow-md border border-sky-100 flex-shrink-0 bg-white"
            />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-gray-900 leading-tight">
                  Instalar ClinicNova
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800">
                  App Oficial
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                Ordenador (Mac / Windows), Móvil y Tablet
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
            aria-label="Cerrar"
          >
            <i className="ri-close-line text-lg"></i>
          </button>
        </div>

        {/* Contenido / Ventajas */}
        <div className="p-5 space-y-4">
          <div className="space-y-2.5">
            <div className="flex items-center gap-3 text-xs text-gray-700">
              <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center text-xs flex-shrink-0">
                <i className="ri-check-line"></i>
              </div>
              <span><strong>Icono oficial ClinicNova:</strong> Acceso directo en tu Dock, Escritorio o Inicio.</span>
            </div>
            <div className="flex items-center gap-3 text-xs text-gray-700">
              <div className="w-6 h-6 rounded-full bg-sky-100 text-sky-600 flex items-center justify-center text-xs flex-shrink-0">
                <i className="ri-macbook-line"></i>
              </div>
              <span><strong>Ventana independiente:</strong> Sin pestañas ni barras del navegador.</span>
            </div>
            <div className="flex items-center gap-3 text-xs text-gray-700">
              <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center text-xs flex-shrink-0">
                <i className="ri-flashlight-line"></i>
              </div>
              <span><strong>Carga instantánea:</strong> Agenda, pacientes y alertas en tiempo real.</span>
            </div>
          </div>

          {/* Acción o guía según navegador y dispositivo */}
          {deferredPrompt ? (
            <div className="pt-1">
              <button
                type="button"
                onClick={handleInstallClick}
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-sky-600 hover:from-blue-700 hover:to-sky-700 text-white font-semibold text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <i className="ri-download-cloud-2-line text-lg"></i>
                <span>Instalar ClinicNova en este dispositivo</span>
              </button>
            </div>
          ) : isIOS ? (
            <div className="p-3.5 bg-slate-50 rounded-xl border border-gray-200/80 text-xs space-y-2">
              <p className="font-semibold text-gray-800 flex items-center gap-1.5">
                <i className="ri-apple-fill text-gray-900 text-sm"></i>
                Pasos en iPhone o iPad (Safari):
              </p>
              <ol className="list-decimal list-inside space-y-1 text-gray-600 leading-relaxed text-[11px]">
                <li>Toca <strong>Compartir</strong> <i className="ri-share-box-line text-sky-600 font-bold mx-0.5"></i> en la barra de Safari.</li>
                <li>Elige <strong>«Añadir a la pantalla de inicio»</strong> <i className="ri-add-box-line text-sky-600 font-bold mx-0.5"></i>.</li>
                <li>Pulsa <strong>«Añadir»</strong> arriba a la derecha.</li>
              </ol>
            </div>
          ) : isMacSafari ? (
            <div className="p-3.5 bg-slate-50 rounded-xl border border-gray-200/80 text-xs space-y-2">
              <p className="font-semibold text-gray-800 flex items-center gap-1.5">
                <i className="ri-apple-fill text-gray-900 text-sm"></i>
                Añadir al Dock en Mac (Safari):
              </p>
              <ol className="list-decimal list-inside space-y-1 text-gray-600 leading-relaxed text-[11px]">
                <li>En la barra superior de Safari abre <strong>Archivo → «Añadir al Dock…»</strong> (o pulsa <i className="ri-share-box-line text-sky-600 font-bold mx-0.5"></i> <strong>Compartir → Añadir al Dock</strong>).</li>
                <li>Confirma el nombre <strong>ClinicNova</strong> y pulsa <strong>«Añadir»</strong>.</li>
              </ol>
            </div>
          ) : (
            <div className="p-3.5 bg-slate-50 rounded-xl border border-gray-200/80 text-xs space-y-2">
              <p className="font-semibold text-gray-800 flex items-center gap-1.5">
                <i className="ri-computer-line text-sky-600 text-sm"></i>
                Añadir al inicio en Ordenador (Chrome / Edge):
              </p>
              <ol className="list-decimal list-inside space-y-1 text-gray-600 leading-relaxed text-[11px]">
                <li>Haz clic en el icono de instalar <i className="ri-install-line text-sky-600 font-bold mx-0.5"></i> a la derecha de la barra de direcciones (URL).</li>
                <li>O abre el menú <strong>⋮ → Guardar y compartir → «Instalar ClinicNova…»</strong>.</li>
              </ol>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-gray-50 border-t border-gray-100 flex items-center justify-between">
          <span className="text-[11px] text-gray-400">Icono oficial HD verificado</span>
          <button
            type="button"
            onClick={handleDismiss}
            className="text-xs text-gray-600 hover:text-gray-900 font-semibold cursor-pointer px-2 py-1"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
