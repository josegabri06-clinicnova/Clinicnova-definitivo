import { apiFetch } from '@/utils/api-client';
import { useState, useEffect, lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import MetricCard from './components/MetricCard';
import UpcomingAppointments from './components/UpcomingAppointments';
import RecentActivity from './components/RecentActivity';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { getViewCache, setViewCache } from '@/utils/view-cache';

const AppointmentsChart = lazy(() => import('./components/AppointmentsChart'));

interface DashboardMetrics {
  totalPatients: number;
  todayAppointments: number;
  pendingAppointments: number;
  completedAppointments: number;
}

interface Appointment {
  id: number;
  patientName: string;
  time: string;
  type: string;
  status: string;
  avatar: string;
}

interface Activity {
  id: number;
  type: string;
  description: string;
  time: string;
  icon: string;
  color: string;
}

interface DashboardCachePayload {
  metrics: DashboardMetrics;
  upcomingAppointments: Appointment[];
  recentActivity: Activity[];
  chartData: Array<{ month: string; citas: number }>;
}

const DEFAULT_CHART = [
  { month: 'Ene', citas: 12 },
  { month: 'Feb', citas: 19 },
  { month: 'Mar', citas: 25 },
  { month: 'Abr', citas: 32 },
  { month: 'May', citas: 28 },
  { month: 'Jun', citas: 45 },
  { month: 'Jul', citas: 40 },
  { month: 'Ago', citas: 35 },
  { month: 'Sep', citas: 52 },
  { month: 'Oct', citas: 48 },
];

const REFRESH_INTERVAL_MS = 45000;

export default function DashboardPage() {
  const { user } = useCurrentUser();
  const clinicId = user?.id_clinica ?? null;
  const cached = getViewCache<DashboardCachePayload>(clinicId, 'dashboard');

  const [metrics, setMetrics] = useState<DashboardMetrics>(
    cached?.metrics ?? {
      totalPatients: 0,
      todayAppointments: 0,
      pendingAppointments: 0,
      completedAppointments: 0,
    }
  );
  const [upcomingAppointments, setUpcomingAppointments] = useState<Appointment[]>(
    cached?.upcomingAppointments ?? []
  );
  const [recentActivity, setRecentActivity] = useState<Activity[]>(
    cached?.recentActivity ?? []
  );
  const [chartData, setChartData] = useState<Array<{ month: string; citas: number }>>(
    cached?.chartData ?? DEFAULT_CHART
  );
  const [loading, setLoading] = useState<boolean>(!cached);
  const [refreshing, setRefreshing] = useState(false);

  const loadDashboardData = async (showFullLoader = false) => {
    try {
      if (showFullLoader) setLoading(true);

      const res = await apiFetch('/api/dashboard/stats');
      const data = await res.json();

      if (data.success && data.metrics) {
        const nextChart =
          data.chartData && data.chartData.length > 0 ? data.chartData : chartData;
        const payload: DashboardCachePayload = {
          metrics: data.metrics,
          upcomingAppointments: data.upcomingAppointments || [],
          recentActivity: data.recentActivity || [],
          chartData: nextChart,
        };
        setMetrics(payload.metrics);
        setUpcomingAppointments(payload.upcomingAppointments);
        setRecentActivity(payload.recentActivity);
        setChartData(payload.chartData);
        if (clinicId) {
          setViewCache(clinicId, 'dashboard', payload);
        }
      }
    } catch (error) {
      console.error('Error loading dashboard data:', error);
    } finally {
      if (showFullLoader) setLoading(false);
    }
  };

  useEffect(() => {
    const hasCache = Boolean(getViewCache<DashboardCachePayload>(clinicId, 'dashboard'));
    void loadDashboardData(!hasCache);

    const handleClinicChange = () => {
      void loadDashboardData(false);
    };

    const handleVisibility = () => {
      if (!document.hidden) {
        void loadDashboardData(false);
      }
    };

    const interval = window.setInterval(() => {
      if (!document.hidden) {
        void loadDashboardData(false);
      }
    }, REFRESH_INTERVAL_MS);

    window.addEventListener('clinicnova-superadmin-clinic-change', handleClinicChange);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('clinicnova-superadmin-clinic-change', handleClinicChange);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicId]);

  const refreshData = async () => {
    setRefreshing(true);
    await loadDashboardData(false);
    setRefreshing(false);
  };

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Buenos días';
    if (hour < 19) return 'Buenas tardes';
    return 'Buenas noches';
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-8 w-48 bg-slate-200/80 rounded-xl" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          <div className="h-24 bg-white rounded-2xl border border-gray-200/70" />
          <div className="h-24 bg-white rounded-2xl border border-gray-200/70" />
          <div className="h-24 bg-white rounded-2xl border border-gray-200/70" />
          <div className="h-24 bg-white rounded-2xl border border-gray-200/70" />
        </div>
        <div className="h-64 bg-white rounded-2xl border border-gray-200/70" />
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6 max-w-[1600px] mx-auto">
      {/* Cabecera compacta y accionable */}
      <div className="flex items-start sm:items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs sm:text-sm font-medium text-teal-600 flex items-center gap-1.5 truncate">
            <span>{getGreeting()}</span>
            {user?.nombre && (
              <>
                <span className="text-gray-300">·</span>
                <span className="font-semibold text-gray-800 truncate">{user.nombre}</span>
              </>
            )}
            {user?.clinicaNombre && (
              <>
                <span className="text-gray-300 hidden sm:inline">·</span>
                <span className="text-gray-500 font-normal truncate hidden sm:inline">
                  {user.clinicaNombre}
                </span>
              </>
            )}
          </p>
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 mt-0.5 leading-tight">
            Panel de Control
          </h1>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => refreshData()}
            disabled={refreshing}
            className="h-10 px-2.5 sm:px-3 text-xs font-semibold text-gray-700 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Actualizar métricas"
          >
            <i className={`ri-refresh-line text-sm ${refreshing ? 'animate-spin text-sky-600' : ''}`}></i>
            <span className="hidden sm:inline">{refreshing ? 'Actualizando...' : 'Actualizar'}</span>
          </button>
          <Link
            to="/admin/citas"
            className="h-10 px-3 sm:px-3.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl transition-colors flex items-center gap-1.5 shadow-2xs"
          >
            <i className="ri-calendar-check-line text-sm"></i>
            <span>Ver agenda</span>
          </Link>
        </div>
      </div>

      {/* KPIs en cuadrícula Bento 2x2 en móvil para ver todo sin hacer scroll */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <MetricCard
          title="Citas Hoy"
          value={metrics.todayAppointments}
          icon="ri-calendar-check-line"
          color="sky"
          to="/admin/citas"
        />
        <MetricCard
          title="Pendientes"
          value={metrics.pendingAppointments}
          icon="ri-time-line"
          color="amber"
          to="/admin/citas"
        />
        <MetricCard
          title="Pacientes"
          value={metrics.totalPatients}
          icon="ri-user-heart-line"
          color="teal"
          to="/admin/pacientes"
        />
        <MetricCard
          title="Completadas"
          value={metrics.completedAppointments}
          icon="ri-checkbox-circle-line"
          color="emerald"
          to="/admin/citas"
        />
      </div>

      {/* En móvil primero las Próximas Citas de hoy, luego la gráfica histórica */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        <div className="order-2 lg:order-1 lg:col-span-2">
          <Suspense
            fallback={
              <div className="bg-white rounded-2xl p-6 border border-gray-200/80 h-[280px] flex items-center justify-center">
                <i className="ri-loader-4-line text-2xl text-gray-300 animate-spin"></i>
              </div>
            }
          >
            <AppointmentsChart data={chartData} />
          </Suspense>
        </div>
        <div className="order-1 lg:order-2">
          <UpcomingAppointments appointments={upcomingAppointments} />
        </div>
      </div>

      <div className="cv-auto">
        <RecentActivity activities={recentActivity} />
      </div>
    </div>
  );
}
