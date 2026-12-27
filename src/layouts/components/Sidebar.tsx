import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useIsSuperAdmin } from '@/hooks/useIsSuperAdmin';
import ClinicNovaLogo from '../../components/ClinicNovaLogo';
import { useDoctorSession } from '@/context/DoctorSessionContext';

interface SidebarProps {
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onOpenInstall?: () => void;
  userName: string;
  userEmail: string;
  userInicial: string;
}

interface MenuItem {
  name: string;
  path: string;
  icon: string;
  badge?: string;
  superAdminOnly?: boolean;
}

interface MenuGroup {
  id: string;
  label: string;
  icon: string;
  items: MenuItem[];
}

/** Accesos directos siempre visibles, fuera de los grupos */
const topItems: MenuItem[] = [
  { name: 'Solicitudes de demo', path: '/admin/solicitudes', icon: 'ri-inbox-2-line', superAdminOnly: true },
  { name: 'Dashboard', path: '/admin/dashboard', icon: 'ri-dashboard-line' },
];

/** Secciones agrupadas y plegables */
const menuGroups: MenuGroup[] = [
  {
    id: 'pacientes',
    label: 'Agenda y pacientes',
    icon: 'ri-calendar-2-line',
    items: [
      { name: 'Citas', path: '/admin/citas', icon: 'ri-calendar-check-line' },
      { name: 'Pacientes', path: '/admin/pacientes', icon: 'ri-user-heart-line' },
      { name: 'Historial Médico', path: '/admin/historial-medico', icon: 'ri-file-list-3-line' },
    ],
  },
  {
    id: 'facturacion',
    label: 'Ventas y facturación',
    icon: 'ri-money-euro-circle-line',
    items: [
      { name: 'Presupuestos', path: '/admin/presupuestos', icon: 'ri-file-list-2-line', badge: 'Nuevo' },
      { name: 'Facturas', path: '/admin/facturas', icon: 'ri-file-text-line' },
      { name: 'Procesar Factura IA', path: '/admin/procesar-factura', icon: 'ri-sparkling-line' },
      { name: 'Informes Fiscales', path: '/admin/informes-fiscales', icon: 'ri-bar-chart-box-line' },
    ],
  },
  {
    id: 'clinica',
    label: 'Clínica y ajustes',
    icon: 'ri-hospital-line',
    items: [
      { name: 'Equipo & PINs', path: '/admin/equipo', icon: 'ri-team-line', badge: 'PIN' },
      { name: 'Clínicas', path: '/admin/clinicas', icon: 'ri-hospital-line', superAdminOnly: true, badge: 'SuperAdmin' },
      { name: 'Registro de accesos', path: '/admin/auditoria', icon: 'ri-shield-keyhole-line' },
      { name: 'Configuración', path: '/admin/configuracion', icon: 'ri-settings-3-line' },
    ],
  },
];

const DOCTOR_ALLOWED_PATHS = ['/admin/citas', '/admin/pacientes', '/admin/historial-medico', '/admin/presupuestos'];
const GROUPS_STORAGE_KEY = 'clinicnova_sidebar_groups';
const DEFAULT_OPEN_GROUPS: Record<string, boolean> = { pacientes: true, facturacion: false, clinica: false };

function readOpenGroups(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(GROUPS_STORAGE_KEY);
    if (raw) return { ...DEFAULT_OPEN_GROUPS, ...JSON.parse(raw) };
  } catch {
    // almacenamiento no disponible: se usan los valores por defecto
  }
  return DEFAULT_OPEN_GROUPS;
}

function isPathActive(pathname: string, path: string) {
  return pathname === path || pathname.startsWith(`${path}/`);
}

export default function Sidebar({ isOpen, onToggle, onClose, onOpenInstall, userName, userEmail, userInicial }: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { isDoctorMode, activeDoctor, exitDoctorMode } = useDoctorSession();

  // Check if user is superadmin
  const { isSuperAdmin } = useIsSuperAdmin();

  // Grupos abiertos/cerrados (se recuerda en este navegador)
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(readOpenGroups);
  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try { localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(next)); } catch { /* sin almacenamiento */ }
      return next;
    });
  };

  const isVisible = (item: MenuItem) => {
    // En Modo Doctor con PIN, aislar estrictamente a tareas clínicas
    if (isDoctorMode && !DOCTOR_ALLOWED_PATHS.includes(item.path)) return false;
    if (item.superAdminOnly && !isSuperAdmin) return false;
    return true;
  };

  const visibleTop = topItems.filter(isVisible);
  const visibleGroups = menuGroups
    .map((g) => ({ ...g, items: g.items.filter(isVisible) }))
    .filter((g) => g.items.length > 0);

  const renderBadge = (badge: string) => (
    <span
      className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md inline-flex items-center gap-1 flex-shrink-0 ${
        badge === 'En vivo'
          ? 'bg-emerald-500/10 text-emerald-700 border border-emerald-300'
          : 'bg-indigo-500/10 text-indigo-700 border border-indigo-200/50'
      }`}
    >
      {badge === 'En vivo' && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>}
      {badge}
    </span>
  );

  const renderItem = (item: MenuItem, nested: boolean) => {
    const isActive = isPathActive(location.pathname, item.path);
    const itemName = isDoctorMode && item.path === '/admin/citas' ? 'Mi Agenda' : item.name;
    return (
      <li key={item.path}>
        <Link
          to={item.path}
          onClick={handleMenuItemClick}
          title={!isOpen ? itemName : undefined}
          className={`flex items-center gap-3 px-3 ${nested && isOpen ? 'py-2 pl-4' : 'py-2.5'} rounded-xl transition-all whitespace-nowrap cursor-pointer ${
            isActive
              ? 'bg-sky-50 text-sky-600 font-semibold shadow-2xs'
              : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900 font-medium'
          }`}
        >
          <i className={`${item.icon} ${nested && isOpen ? 'text-lg' : 'text-xl'} ${isActive ? 'text-sky-600' : 'text-gray-500'}`}></i>
          {isOpen && (
            <div className="flex items-center justify-between gap-2 flex-1 min-w-0">
              <span className={`truncate ${nested ? 'text-[15px]' : ''}`}>{itemName}</span>
              {item.badge && !isDoctorMode && (item.badge === 'En vivo' ? (
                // Indicador compacto para que el nombre no se corte
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse flex-shrink-0" title="En vivo"></span>
              ) : renderBadge(item.badge))}
            </div>
          )}
        </Link>
      </li>
    );
  };

  const handleMenuItemClick = () => {
    // Cerrar sidebar en móvil al hacer clic en un ítem
    onClose();
  };

  const handleLockDoctorMode = () => {
    exitDoctorMode();
    navigate('/admin/perfiles');
  };

  return (
    <>
      {/* Mobile Overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-xs z-30 lg:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-72 lg:w-64 bg-white border-r border-gray-200 transform transition-transform duration-300 ease-in-out ${
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${!isOpen && 'lg:w-20'}`}
      >
        <div className="flex flex-col h-full">
          {/* Logo oficial de ClinicNova (Tipografía Espectacular) */}
          <div className="flex items-center justify-between h-16 px-5 border-b border-gray-200">
            <Link to={isDoctorMode ? "/admin/citas" : "/admin/dashboard"} className="flex items-center group py-2">
              {isOpen ? (
                <ClinicNovaLogo size="md" />
              ) : (
                <img
                  src="/favicon.svg?v=20261227"
                  alt="CN"
                  className="w-8 h-8 rounded-xl shadow-xs group-hover:scale-105 transition-transform"
                />
              )}
            </Link>
            {/* Botón cerrar en móvil */}
            <button
              onClick={onClose}
              className="lg:hidden w-8 h-8 flex items-center justify-center text-gray-500 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
            >
              <i className="ri-close-line text-xl"></i>
            </button>
          </div>

          {/* Navigation */}
          <nav className="flex-1 overflow-y-auto py-4">
            <ul className="space-y-1 px-3">
              {visibleTop.map((item) => renderItem(item, false))}
            </ul>

            <div className="mt-3 space-y-1 px-3">
              {visibleGroups.map((group) => {
                const hasActive = group.items.some((i) => isPathActive(location.pathname, i.path));
                // En Modo Doctor (pocas opciones) y con la barra contraída, todo se muestra sin plegar
                const expanded = !isOpen || isDoctorMode || hasActive || !!openGroups[group.id];
                const hiddenBadge = !expanded && !isDoctorMode ? group.items.find((i) => i.badge === 'En vivo' || i.badge === 'Nuevo') : undefined;

                return (
                  <div key={group.id} className={isOpen ? '' : 'pt-2 mt-2 border-t border-gray-100'}>
                    {isOpen && !isDoctorMode && (
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.id)}
                        aria-expanded={expanded}
                        disabled={hasActive}
                        title={hasActive ? 'Contiene la página actual' : undefined}
                        className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-colors ${
                          hasActive ? 'text-gray-700 cursor-default' : 'text-gray-400 hover:text-gray-700 hover:bg-gray-50 cursor-pointer'
                        }`}
                      >
                        <i className={`${group.icon} text-sm`}></i>
                        <span className="flex-1 text-left truncate">{group.label}</span>
                        {hiddenBadge && (
                          <span
                            className={`w-2 h-2 rounded-full ${hiddenBadge.badge === 'En vivo' ? 'bg-emerald-500 animate-pulse' : 'bg-indigo-500'}`}
                            title={`${hiddenBadge.name}: ${hiddenBadge.badge}`}
                          ></span>
                        )}
                        <i className={`ri-arrow-down-s-line text-base transition-transform duration-200 ${expanded ? '' : '-rotate-90'}`}></i>
                      </button>
                    )}
                    <div
                      className={`grid transition-[grid-template-rows] duration-200 ease-out ${expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
                    >
                      <ul className={`overflow-hidden space-y-0.5 ${isOpen && !isDoctorMode ? 'ml-2 pl-2 border-l border-gray-100' : ''}`}>
                        {group.items.map((item) => renderItem(item, true))}
                      </ul>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Acceso rápido Instalar App (Escritorio & Móvil) */}
            {onOpenInstall && (
              <div className="px-3 mx-2 mt-3">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenInstall();
                  }}
                  className="w-full py-2 px-2.5 bg-sky-50/80 hover:bg-sky-100 border border-sky-200/80 text-sky-700 text-xs font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  title="Añadir ClinicNova al inicio o Dock con el logo oficial"
                >
                  <i className="ri-download-cloud-2-line text-sky-600 text-sm"></i>
                  {isOpen ? <span>Instalar App ClinicNova</span> : null}
                </button>
              </div>
            )}

            {/* Botón de Bloqueo / Cambio de Doctor para ordenador compartido */}
            {isDoctorMode ? (
              <div className="p-3 mx-2 mt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={handleLockDoctorMode}
                  className="w-full py-2.5 px-3 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-colors"
                  title="Bloquear pantalla y cambiar de doctor"
                >
                  <i className="ri-lock-line text-sm"></i>
                  {isOpen ? <span>Bloquear / Cambiar Doctor</span> : null}
                </button>
              </div>
            ) : (
              <div className="p-3 mx-2 mt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => {
                    exitDoctorMode();
                    navigate('/admin/perfiles');
                  }}
                  className="w-full py-2 px-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  title="Bloquear pantalla y volver a la selección de perfiles con PIN"
                >
                  <i className="ri-lock-password-line text-teal-600 text-sm"></i>
                  {isOpen ? <span>Cambiar Perfil (PIN)</span> : null}
                </button>
              </div>
            )}
          </nav>

          {/* User Profile */}
          <div className="border-t border-gray-200 p-3">
            <button
              onClick={() => { navigate('/admin/perfil'); onClose(); }}
              className="w-full flex items-center gap-3 hover:bg-gray-50 rounded-xl p-2 transition-colors cursor-pointer text-left group"
            >
              <div className="w-9 h-9 bg-sky-100 rounded-full flex items-center justify-center flex-shrink-0 group-hover:bg-sky-200 transition-colors">
                <span className="text-sky-600 text-xs font-bold">{userInicial}</span>
              </div>
              {isOpen && (
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-gray-900 truncate">
                    {userName}
                  </p>
                  <p className="text-[11px] text-gray-500 truncate">{userEmail}</p>
                </div>
              )}
              {isOpen && (
                <div className="w-5 h-5 flex items-center justify-center text-gray-400 group-hover:text-gray-600 flex-shrink-0">
                  <i className="ri-arrow-right-s-line text-base"></i>
                </div>
              )}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}