import { Link, useLocation } from 'react-router-dom';
import { useDoctorSession } from '../../context/DoctorSessionContext';

interface MobileBottomNavProps {
  onOpenMenu: () => void;
  onOpenInstall: () => void;
}

export default function MobileBottomNav({ onOpenMenu }: MobileBottomNavProps) {
  const location = useLocation();
  const { isDoctorMode } = useDoctorSession();

  const navItems = isDoctorMode
    ? [
        {
          name: 'Agenda',
          path: '/admin/citas',
          icon: 'ri-calendar-check-line',
          activeIcon: 'ri-calendar-check-fill',
        },
        {
          name: 'Pacientes',
          path: '/admin/pacientes',
          icon: 'ri-user-heart-line',
          activeIcon: 'ri-user-heart-fill',
        },
        {
          name: 'Historial',
          path: '/admin/historial-medico',
          icon: 'ri-file-list-3-line',
          activeIcon: 'ri-file-list-3-fill',
        },
        {
          name: 'Presup.',
          path: '/admin/presupuestos',
          icon: 'ri-file-list-2-line',
          activeIcon: 'ri-file-list-2-fill',
        },
      ]
    : [
        {
          name: 'Inicio',
          path: '/admin/dashboard',
          icon: 'ri-dashboard-3-line',
          activeIcon: 'ri-dashboard-3-fill',
        },
        {
          name: 'Citas',
          path: '/admin/citas',
          icon: 'ri-calendar-check-line',
          activeIcon: 'ri-calendar-check-fill',
        },
        {
          name: 'Pacientes',
          path: '/admin/pacientes',
          icon: 'ri-user-heart-line',
          activeIcon: 'ri-user-heart-fill',
        },
        {
          name: 'Facturas',
          path: '/admin/facturas',
          icon: 'ri-file-text-line',
          activeIcon: 'ri-file-text-fill',
        },
      ];

  return (
    <nav
      aria-label="Navegación principal móvil"
      className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-gray-200/90 lg:hidden shadow-[0_-4px_20px_rgba(15,23,42,0.06)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 items-center h-16 px-1.5 max-w-lg mx-auto">
        {navItems.map((item) => {
          const isActive = location.pathname === item.path || location.pathname.startsWith(`${item.path}/`);
          return (
            <Link
              key={item.path}
              to={item.path}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-[48px] flex flex-col items-center justify-center py-1 transition-colors relative touch-manipulation select-none ${
                isActive ? 'text-sky-600' : 'text-gray-500 active:text-gray-900'
              }`}
            >
              <div
                className={`w-11 h-7 flex items-center justify-center rounded-full transition-colors ${
                  isActive ? 'bg-sky-50' : 'bg-transparent'
                }`}
              >
                <i className={`${isActive ? item.activeIcon : item.icon} text-xl`}></i>
              </div>
              <span
                className={`text-[10px] mt-0.5 tracking-tight truncate max-w-full px-0.5 ${
                  isActive ? 'font-bold text-sky-600' : 'font-medium text-gray-500'
                }`}
              >
                {item.name}
              </span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={onOpenMenu}
          className="min-h-[48px] flex flex-col items-center justify-center py-1 text-gray-500 active:text-gray-900 transition-colors cursor-pointer touch-manipulation select-none"
        >
          <div className="w-11 h-7 flex items-center justify-center rounded-full bg-gray-50/80">
            <i className="ri-menu-4-line text-xl"></i>
          </div>
          <span className="text-[10px] mt-0.5 tracking-tight font-medium text-gray-500">
            Menú
          </span>
        </button>
      </div>
    </nav>
  );
}
