import { useState, useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import MobileBottomNav from './components/MobileBottomNav';
import PWAInstallPrompt from './components/PWAInstallPrompt';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useNoIndex } from '../hooks/useNoIndex';

export default function DashboardLayout() {
  useNoIndex();

  // Sidebar cerrado por defecto en móvil
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showInstallPrompt, setShowInstallPrompt] = useState(false);
  const { user } = useCurrentUser() ?? {};

  // Detectar tamaño de pantalla y ajustar sidebar
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 1024) {
        setSidebarOpen(true);
      } else {
        setSidebarOpen(false);
      }
    };

    // Ejecutar al montar
    handleResize();

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Guard against missing user data to prevent runtime errors
  const userName = user?.nombre ?? 'Usuario';
  const userEmail = user?.email ?? '';
  const userInicial = user?.inicial ?? '';
  const userRol = user?.rol ?? '';

  const handleSidebarToggle = () => {
    setSidebarOpen(!sidebarOpen);
  };

  const handleCloseSidebar = () => {
    // Solo cerrar en móvil
    if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  };

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden text-slate-900">
      {/* Sidebar */}
      <Sidebar
        isOpen={sidebarOpen}
        onToggle={handleSidebarToggle}
        onClose={handleCloseSidebar}
        onOpenInstall={() => setShowInstallPrompt(true)}
        userName={userName}
        userEmail={userEmail}
        userInicial={userInicial}
      />

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden relative">
        {/* TopBar */}
        <TopBar
          onMenuClick={handleSidebarToggle}
          onOpenInstall={() => setShowInstallPrompt(true)}
          userName={userName}
          userRol={userRol}
          userInicial={userInicial}
        />

        {/* Page Content with bottom padding for mobile navigation bar */}
        <main className="flex-1 overflow-y-auto p-3 sm:p-4 lg:p-6 pb-24 lg:pb-6">
          <Outlet />
        </main>

        {/* Barra de Navegación Inferior Nativa en Móvil */}
        <MobileBottomNav
          onOpenMenu={() => setSidebarOpen(true)}
          onOpenInstall={() => setShowInstallPrompt(true)}
        />
      </div>

      {/* Modal / Banner de Instalación PWA en Móvil & Tablet */}
      <PWAInstallPrompt
        forceShow={showInstallPrompt}
        onClose={() => setShowInstallPrompt(false)}
      />
    </div>
  );
}