import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useDoctorSession } from '../context/DoctorSessionContext';
import { getPendingMfaFactorId } from '../utils/mfa';

export default function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const location = useLocation();
  const { activeProfile } = useDoctorSession();

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      // Con la verificación en dos pasos activada, una sesión que solo ha superado la contraseña no es suficiente
      const mfaPending = session ? await getPendingMfaFactorId() : null;
      setIsAuthenticated(!!session && !mfaPending);
      setLoading(false);
    };

    checkAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        setIsAuthenticated(false);
        return;
      }
      // No llamar a otros métodos de supabase.auth de forma síncrona dentro del callback (evita bloqueos)
      setTimeout(() => {
        getPendingMfaFactorId().then((pending) => setIsAuthenticated(!pending));
      }, 0);
    });

    return () => subscription.unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-200">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-teal-500/30 border-t-teal-400 rounded-full animate-spin"></div>
          <p className="text-sm text-slate-400">Verificando sesión clínica...</p>
        </div>
      </div>
    );
  }

  // 1. Si no hay sesión maestra (correo y contraseña), ir al login
  if (!isAuthenticated) {
    return <Navigate to="/admin/login" replace />;
  }

  // 2. Si la ruta es la pantalla de selección de perfiles con PIN, permitir acceso
  if (location.pathname === '/admin/perfiles') {
    return <>{children}</>;
  }

  // 3. Para entrar al resto del panel administrativo (/admin/*), se exige haber seleccionado perfil con PIN
  if (!activeProfile) {
    return <Navigate to="/admin/perfiles" replace />;
  }

  return <>{children}</>;
}
