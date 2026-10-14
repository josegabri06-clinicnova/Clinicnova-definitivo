import { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import ClinicNovaLogo from '../../components/ClinicNovaLogo';

interface TopBarProps {
  onMenuClick: () => void;
  onOpenInstall?: () => void;
  userName: string;
  userRol: string;
  userInicial: string;
}

interface Notification {
  id: string;
  type: 'cita_creada' | 'cita_cancelada' | 'cita_modificada' | 'cita_adelantada' | 'cita_completada' | 'factura' | 'factura_vencida';
  category: 'citas' | 'facturas';
  channel: 'whatsapp' | 'plataforma';
  title: string;
  description: string;
  time: string;
  timestamp: number;
  link: string;
  citaId?: number | string;
  facturaId?: number | string;
}

const timeAgo = (dateStr: string): string => {
  if (!dateStr) return 'Reciente';
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now.getTime() - date.getTime();
  if (isNaN(diffMs) || diffMs < 0) return 'Ahora mismo';
  const diffMin = Math.floor(diffMs / 60000);
  const diffHrs = Math.floor(diffMin / 60);
  const diffDays = Math.floor(diffHrs / 24);

  if (diffMin < 1) return 'Ahora mismo';
  if (diffMin < 60) return `hace ${diffMin}m`;
  if (diffHrs < 24) return `hace ${diffHrs}h`;
  if (diffDays === 1) return 'Ayer';
  return `hace ${diffDays}d`;
};

export default function TopBar({
  onMenuClick,
  onOpenInstall,
  userName,
  userRol,
  userInicial,
}: TopBarProps) {
  const navigate = useNavigate();
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(() => {
    try {
      if (typeof window !== 'undefined') {
        const stored = localStorage.getItem('clinicnova_read_notifs');
        return stored ? new Set(JSON.parse(stored)) : new Set();
      }
    } catch {}
    return new Set();
  });
  const notifRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter(n => !readIds.has(n.id)).length;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const markIdsAsRead = (ids: string[]) => {
    setReadIds(prev => {
      const next = new Set(prev);
      ids.forEach(id => next.add(id));
      try {
        localStorage.setItem('clinicnova_read_notifs', JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });
  };

  const fetchNotifications = async () => {
    try {
      const [citasRes, facturasRes] = await Promise.all([
        supabase
          .from('citas_generadas_v2')
          .select('id_cita, nombre_cliente, telefono, motivo, fecha, estado, notas, created_at, updated_at')
          .order('updated_at', { ascending: false })
          .limit(20),
        supabase
          .from('facturas')
          .select('id_factura, numero_factura, cliente_nombre, total, estado, fecha_vencimiento, created_at')
          .in('estado', ['pendiente', 'vencida'])
          .order('created_at', { ascending: false })
          .limit(5),
      ]);

      const notifList: Notification[] = [];

      if (citasRes.data) {
        citasRes.data.forEach((c: any) => {
          const estadoNorm = (c.estado || '').toLowerCase().trim();
          const notasNorm = (c.notas || '').toLowerCase();
          const createdAt = c.created_at ? new Date(c.created_at).getTime() : 0;
          const updatedAt = c.updated_at ? new Date(c.updated_at).getTime() : createdAt;
          const isUpdatedLater = updatedAt - createdAt > 15000;

          // Detección precisa de canal (WhatsApp vs Panel de Administración)
          const isWhatsApp =
            notasNorm.includes('whatsapp') ||
            notasNorm.includes('flow') ||
            notasNorm.includes('bot') ||
            notasNorm.includes('anti-huecos') ||
            notasNorm.includes('adelantad') ||
            Boolean(c.telefono && !notasNorm.includes('panel') && !notasNorm.includes('plataforma'));

          const channel: 'whatsapp' | 'plataforma' = isWhatsApp ? 'whatsapp' : 'plataforma';
          const channelName = isWhatsApp ? 'WhatsApp' : 'Plataforma';

          // Fecha y hora formateada en español
          let fechaFormat = '';
          let horaFormat = '';
          if (c.fecha) {
            try {
              const d = new Date(c.fecha);
              fechaFormat = d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
              if (c.fecha.includes('T')) {
                horaFormat = c.fecha.split('T')[1].slice(0, 5) + 'h';
              }
            } catch (e) {}
          }

          let type: Notification['type'] = 'cita_creada';
          let title = `Nueva cita agendada (${channelName})`;
          let description = `${c.nombre_cliente || 'Paciente'} · ${c.motivo || 'Consulta'}${fechaFormat ? ` (${fechaFormat} ${horaFormat})` : ''}`;

          if (estadoNorm === 'cancelada') {
            type = 'cita_cancelada';
            title = `Cita cancelada (${channelName})`;
            description = `${c.nombre_cliente || 'Paciente'} canceló su cita de ${c.motivo || 'consulta'}${fechaFormat ? ` del ${fechaFormat}` : ''}`;
          } else if (notasNorm.includes('anti-huecos') || notasNorm.includes('adelantad')) {
            type = 'cita_adelantada';
            title = `⚡ Hueco recuperado (WhatsApp)`;
            description = `${c.nombre_cliente || 'Paciente'} adelantó su turno a ${fechaFormat} ${horaFormat}`;
          } else if (notasNorm.includes('modificada') || notasNorm.includes('reagend') || (isUpdatedLater && estadoNorm !== 'completada')) {
            type = 'cita_modificada';
            title = `Cita reagendada (${channelName})`;
            description = `${c.nombre_cliente || 'Paciente'} modificó fecha a ${fechaFormat} ${horaFormat}`;
          } else if (estadoNorm === 'completada') {
            type = 'cita_completada';
            title = `Cita completada`;
            description = `${c.nombre_cliente || 'Paciente'} · ${c.motivo || 'Consulta'} atendida`;
          }

          notifList.push({
            id: `cita-${c.id_cita}-${updatedAt}`,
            type,
            category: 'citas',
            channel,
            title,
            description,
            time: timeAgo(c.updated_at || c.created_at),
            timestamp: updatedAt || createdAt,
            link: `/admin/citas?citaId=${c.id_cita}`,
            citaId: c.id_cita,
          });
        });
      }

      if (facturasRes.data) {
        facturasRes.data.forEach((f: any) => {
          const isVencida = f.estado === 'vencida';
          const fCreated = f.created_at ? new Date(f.created_at).getTime() : Date.now();
          notifList.push({
            id: `factura-${f.id_factura}`,
            type: isVencida ? 'factura_vencida' : 'factura',
            category: 'facturas',
            channel: 'plataforma',
            title: isVencida ? 'Factura vencida' : 'Factura pendiente de cobro',
            description: `${f.cliente_nombre || 'Cliente'} · ${f.numero_factura || `#${f.id_factura}`} · ${f.total ? `${Number(f.total).toFixed(2)}€` : ''}`,
            time: timeAgo(f.created_at),
            timestamp: fCreated,
            link: `/admin/facturas?facturaId=${f.id_factura}`,
            facturaId: f.id_factura,
          });
        });
      }

      // Ordenar por timestamp descendente (lo más reciente arriba de todo)
      notifList.sort((a, b) => b.timestamp - a.timestamp);

      setNotifications(notifList);
    } catch (err) {
      console.error('Error fetching notifications:', err);
    } finally {
      setLoadingNotifs(false);
    }
  };

  // Carga inicial y suscripción a Supabase Realtime
  useEffect(() => {
    fetchNotifications();

    const channel = supabase
      .channel('realtime_topbar_notifs')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'citas_generadas_v2' },
        () => {
          fetchNotifications();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'facturas' },
        () => {
          fetchNotifications();
        }
      )
      .subscribe();

    // Polling de respaldo cada 12 segundos
    const pollInterval = setInterval(() => {
      fetchNotifications();
    }, 12000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(pollInterval);
    };
  }, []);

  const handleOpenNotifications = () => {
    const next = !showNotifications;
    setShowNotifications(next);
    if (next) {
      fetchNotifications();
    }
  };

  const handleMarkAllRead = () => {
    markIdsAsRead(notifications.map(n => n.id));
  };

  const handleNotifClick = (notif: Notification) => {
    markIdsAsRead([notif.id]);
    setShowNotifications(false);

    if (notif.citaId) {
      // 1. Despachar evento para que si la página de citas ya está abierta se abra de inmediato
      window.dispatchEvent(
        new CustomEvent('open-appointment-detail', {
          detail: { citaId: notif.citaId }
        })
      );
      // 2. Navegar a /admin/citas con el parámetro citaId
      navigate(`/admin/citas?citaId=${notif.citaId}`);
    } else if (notif.link) {
      navigate(notif.link);
    }
  };

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
      navigate('/admin/login');
    } catch (error) {
      console.error('Error during logout:', error);
    }
  };

  const getNotifVisuals = (type: Notification['type']) => {
    switch (type) {
      case 'cita_cancelada':
        return { icon: 'ri-close-circle-fill', bg: 'bg-rose-100', color: 'text-rose-600', ring: 'border-rose-200' };
      case 'cita_adelantada':
        return { icon: 'ri-flashlight-fill', bg: 'bg-amber-100', color: 'text-amber-600', ring: 'border-amber-200' };
      case 'cita_modificada':
        return { icon: 'ri-history-line', bg: 'bg-sky-100', color: 'text-sky-600', ring: 'border-sky-200' };
      case 'cita_completada':
        return { icon: 'ri-checkbox-circle-fill', bg: 'bg-emerald-100', color: 'text-emerald-600', ring: 'border-emerald-200' };
      case 'factura_vencida':
        return { icon: 'ri-error-warning-fill', bg: 'bg-rose-100', color: 'text-rose-600', ring: 'border-rose-200' };
      case 'factura':
        return { icon: 'ri-file-list-3-fill', bg: 'bg-amber-100', color: 'text-amber-600', ring: 'border-amber-200' };
      case 'cita_creada':
      default:
        return { icon: 'ri-calendar-check-fill', bg: 'bg-teal-100', color: 'text-teal-600', ring: 'border-teal-200' };
    }
  };

  return (
    <div className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-3 sm:px-4 lg:px-6">
      <div className="flex items-center gap-2.5 sm:gap-3 lg:gap-4">
        <button
          onClick={onMenuClick}
          className="w-10 h-10 flex items-center justify-center text-gray-600 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
          title="Menú de opciones"
        >
          <i className="ri-menu-line text-xl"></i>
        </button>

        {/* Logomarca oficial de ClinicNova en móvil y tablet */}
        <Link to="/admin/dashboard" className="lg:hidden flex items-center py-1">
          <ClinicNovaLogo size="sm" />
        </Link>

        <div className="relative hidden lg:block">
          <input
            type="text"
            placeholder="Buscar pacientes, citas..."
            className="w-80 pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-sky-500 focus:border-transparent text-sm bg-white text-gray-900 placeholder:text-gray-400 font-normal"
          />
          <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"></i>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        {/* Botón rápido Instalar App para Tablet y Escritorio */}
        {onOpenInstall && (
          <button
            onClick={onOpenInstall}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-xs font-semibold transition-all cursor-pointer shadow-2xs"
            title="Instalar ClinicNova en tu móvil, tablet o PC"
          >
            <i className="ri-download-cloud-line text-sm text-sky-600"></i>
            <span>Instalar App</span>
          </button>
        )}

        {/* Botón de notificaciones con badge en tiempo real */}
        <div className="relative" ref={notifRef}>
          <button
            onClick={handleOpenNotifications}
            className="relative w-10 h-10 flex items-center justify-center text-gray-600 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
            title={`${unreadCount} movimientos registrados`}
          >
            <i className="ri-notification-3-line text-xl"></i>
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 bg-rose-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center shadow-xs animate-pulse">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {showNotifications && (
            <div
              className="absolute right-0 mt-2 w-96 bg-white rounded-xl border border-gray-200 z-30 overflow-hidden shadow-2xl"
              style={{ boxShadow: '0 12px 32px rgba(0,0,0,0.12)' }}
            >
              {/* Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 bg-slate-50/70">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-gray-900">Movimientos & Alertas</h3>
                  {unreadCount > 0 && (
                    <span className="text-[11px] font-semibold bg-rose-100 text-rose-700 px-2 py-0.5 rounded-full">
                      {unreadCount} nuevos
                    </span>
                  )}
                </div>
                {unreadCount > 0 && (
                  <button
                    onClick={handleMarkAllRead}
                    className="text-xs text-sky-600 hover:text-sky-800 font-medium cursor-pointer whitespace-nowrap"
                  >
                    Marcar leídas
                  </button>
                )}
              </div>

              {/* Content */}
              <div className="max-h-[420px] overflow-y-auto divide-y divide-gray-50">
                {loadingNotifs && notifications.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-10 gap-3">
                    <div className="animate-spin rounded-full h-7 w-7 border-b-2 border-sky-500"></div>
                    <p className="text-xs text-gray-400">Sincronizando movimientos...</p>
                  </div>
                ) : notifications.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 gap-2">
                    <div className="w-12 h-12 flex items-center justify-center bg-gray-100 rounded-full">
                      <i className="ri-notification-off-line text-xl text-gray-400"></i>
                    </div>
                    <p className="text-sm text-gray-700 font-medium">Sin movimientos recientes</p>
                    <p className="text-xs text-gray-400">Los cambios de WhatsApp y la plataforma aparecerán aquí</p>
                  </div>
                ) : (
                  <ul className="divide-y divide-gray-100">
                    {notifications.map((n) => {
                      const { icon, bg, color } = getNotifVisuals(n.type);
                      const isUnread = !readIds.has(n.id);
                      return (
                        <li key={n.id}>
                          <button
                            onClick={() => handleNotifClick(n)}
                            className={`w-full flex items-start gap-3 px-4 py-3 hover:bg-slate-50 transition-colors text-left cursor-pointer ${
                              isUnread ? 'bg-sky-50/50' : ''
                            }`}
                          >
                            <div className={`w-9 h-9 flex items-center justify-center ${bg} rounded-lg flex-shrink-0 mt-0.5 shadow-xs`}>
                              <i className={`${icon} ${color} text-base`}></i>
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <p className={`text-xs md:text-sm font-semibold ${isUnread ? 'text-gray-900' : 'text-gray-700'} leading-snug`}>
                                  {n.title}
                                </p>
                                <span className="text-[11px] text-gray-400 whitespace-nowrap flex-shrink-0 mt-0.5">
                                  {n.time}
                                </span>
                              </div>
                              <p className="text-xs text-gray-600 mt-0.5 leading-snug line-clamp-2">
                                {n.description}
                              </p>
                              <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                                {n.channel === 'whatsapp' ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    <i className="ri-whatsapp-fill"></i> WhatsApp
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200">
                                    <i className="ri-computer-line"></i> Plataforma
                                  </span>
                                )}
                                <span className="text-[10px] text-sky-600 font-medium hover:underline">
                                  · Ver ficha completa →
                                </span>
                              </div>
                            </div>
                            {isUnread && (
                              <div className="w-2 h-2 bg-sky-500 rounded-full flex-shrink-0 mt-2"></div>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Footer */}
              {notifications.length > 0 && (
                <div className="border-t border-gray-100 px-5 py-3 bg-slate-50/50 flex items-center justify-between">
                  <span className="text-xs text-gray-500">Sincronización en vivo activa</span>
                  <button
                    onClick={() => { setShowNotifications(false); navigate('/admin/citas'); }}
                    className="text-xs text-sky-600 hover:text-sky-800 font-semibold cursor-pointer"
                  >
                    Ver todas las citas →
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Menú de usuario */}
        <div className="relative">
          <button
            onClick={() => setShowUserMenu(!showUserMenu)}
            className="flex items-center gap-2 lg:gap-3 hover:bg-gray-100 rounded-lg px-2 lg:px-3 py-2 transition-colors cursor-pointer"
          >
            <div className="w-8 h-8 bg-teal-500 rounded-full flex items-center justify-center text-white font-semibold text-sm">
              {userInicial}
            </div>
            <div className="hidden md:block text-left">
              <p className="text-sm font-medium text-gray-900">{userName}</p>
              <p className="text-xs text-gray-500">{userRol}</p>
            </div>
            <i className="ri-arrow-down-s-line text-gray-400 hidden md:block"></i>
          </button>

          {showUserMenu && (
            <>
              <div
                className="fixed inset-0 z-10"
                onClick={() => setShowUserMenu(false)}
              ></div>
              <div className="absolute right-0 mt-2 w-56 bg-white rounded-lg border border-gray-200 py-2 z-20"
                style={{ boxShadow: '0 8px 24px rgba(0,0,0,0.08)' }}>
                <button
                  onClick={() => { navigate('/admin/configuracion'); setShowUserMenu(false); }}
                  className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 flex items-center gap-3 cursor-pointer"
                >
                  <i className="ri-settings-3-line"></i>
                  Configuración
                </button>
                <button
                  onClick={() => { navigate('/admin/perfil'); setShowUserMenu(false); }}
                  className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 flex items-center gap-3 cursor-pointer"
                >
                  <i className="ri-user-line"></i>
                  Mi perfil
                </button>
                {onOpenInstall && (
                  <button
                    onClick={() => { onOpenInstall(); setShowUserMenu(false); }}
                    className="w-full px-4 py-2 text-left text-sm text-sky-700 hover:bg-sky-50 flex items-center gap-3 cursor-pointer font-medium"
                  >
                    <i className="ri-download-cloud-line text-sky-600"></i>
                    Instalar App en Móvil
                  </button>
                )}
                <div className="border-t border-gray-200 my-2"></div>
                <button
                  onClick={handleLogout}
                  className="w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50 flex items-center gap-3 cursor-pointer"
                >
                  <i className="ri-logout-box-line"></i>
                  Cerrar sesión
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
