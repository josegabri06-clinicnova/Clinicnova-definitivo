import { useState, useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import MobileBottomNav from './components/MobileBottomNav';
import PWAInstallPrompt from './components/PWAInstallPrompt';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useNoIndex } from '../hooks/useNoIndex';
import { useDoctorSession } from '../context/DoctorSessionContext';

function DashboardLayoutContent() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showInstallPrompt, setShowInstallPrompt] = useState(false);
  const { user, loading: cargandoUsuario } = useCurrentUser() ?? {};
  const sinClinica = !cargandoUsuario && !!user?.email && !user?.id_clinica;
  const { activeProfile, activeDoctor, isDoctorMode } = useDoctorSession();

  // Detectar tamaño de pantalla y ajustar sidebar solo al cruzar el breakpoint lg (1024px)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    setSidebarOpen(mq.matches);
    const handleChange = (e: MediaQueryListEvent) => {
      setSidebarOpen(e.matches);
    };
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  // Pre-cargar en segundo plano las pestañas clave del móvil para cambio instantáneo (0ms)
  useEffect(() => {
    const prefetchCoreTabs = () => {
      void import('../views/admin/dashboard/page');
      void import('../views/admin/citas/page');
      void import('../views/admin/pacientes/page');
      void import('../views/admin/facturas/page');
      void import('../views/admin/presupuestos/page');
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(prefetchCoreTabs, { timeout: 1500 });
      return () => win.cancelIdleCallback?.(id);
    }

    const timer = window.setTimeout(prefetchCoreTabs, 500);
    return () => window.clearTimeout(timer);
  }, []);

  const userName = isDoctorMode
    ? (activeDoctor?.displayName || activeDoctor?.nombre || 'Doctor')
    : (activeProfile?.displayName || user?.nombre || 'Director');
  const userEmail = isDoctorMode
    ? (activeDoctor?.especialidad || 'Especialista')
    : (user?.email ?? '');
  const userInicial = isDoctorMode
    ? (activeDoctor?.nombre?.charAt(0) || 'D')
    : (userName.charAt(0) || 'A');
  const userRol = isDoctorMode ? 'Doctor (PIN)' : 'Director General (PIN)';

  const handleSidebarToggle = () => {
    setSidebarOpen((prev) => !prev);
  };

  const handleCloseSidebar = () => {
    if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  };

  return (
    <div className="flex h-dvh bg-slate-50 overflow-hidden text-slate-900">
      <Sidebar
        isOpen={sidebarOpen}
        onToggle={handleSidebarToggle}
        onClose={handleCloseSidebar}
        onOpenInstall={() => setShowInstallPrompt(true)}
        userName={userName}
        userEmail={userEmail}
        userInicial={userInicial}
      />

      <div className="flex-1 flex flex-col overflow-hidden relative min-w-0">
        <TopBar
          onMenuClick={handleSidebarToggle}
          onOpenInstall={() => setShowInstallPrompt(true)}
          userName={userName}
          userRol={userRol}
          userInicial={userInicial}
        />

        {/* Contenido principal con espacio inferior para la barra de navegación móvil */}
        <main className="flex-1 overflow-y-auto overscroll-y-contain px-3 py-3 sm:p-4 lg:p-6 pb-24 lg:pb-6">
          {sinClinica ? (
            <div className="max-w-md mx-auto mt-16 p-6 rounded-2xl bg-white border border-slate-200 shadow-sm text-center">
              <h2 className="text-base font-bold text-slate-900 mb-1">Tu usuario no tiene clínica asignada</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Pide a la dirección de tu clínica que te añada al equipo con este mismo correo ({user?.email}) y vuelve a entrar.
              </p>
            </div>
          ) : (
            <Outlet />
          )}
        </main>

        <MobileBottomNav
          onOpenMenu={() => setSidebarOpen(true)}
          onOpenInstall={() => setShowInstallPrompt(true)}
        />
      </div>

      <PWAInstallPrompt
        forceShow={showInstallPrompt}
        onClose={() => setShowInstallPrompt(false)}
      />
    </div>
  );
}

export default function DashboardLayout() {
  useNoIndex();
  return <DashboardLayoutContent />;
}
