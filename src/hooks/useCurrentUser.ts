import { useSyncExternalStore } from 'react';
import { supabase } from '../lib/supabase';
import { isSuperAdminEmail } from '@/utils/superadmin';

export interface CurrentUser {
  nombre: string;
  email: string;
  rol: string;
  especialidad: string;
  inicial: string;
  clinicaNombre?: string;
  id_trabajador?: number | null;
  /** Clínica activa. `null` mientras se resuelve: no cargues datos hasta tenerla. */
  id_clinica?: number | null;
  isDoctor: boolean;
  isAdmin: boolean;
}

export const SUPERADMIN_CLINIC_KEY = 'clinicnova_superadmin_selected_clinic_id';

const defaultUser: CurrentUser = {
  nombre: 'Usuario',
  email: '',
  rol: '',
  especialidad: '',
  inicial: 'U',
  id_trabajador: null,
  id_clinica: null,
  isDoctor: false,
  isAdmin: true,
};

/**
 * Estado compartido por todas las pantallas: el usuario (y su clínica activa) se resuelve
 * una sola vez y se reparte a todos los componentes. Así, al navegar, cada pantalla recibe
 * la clínica correcta desde el primer render y no carga antes los datos de otra clínica.
 */
let cachedUser: CurrentUser | null = null;
let resolved = false;
let fetchSeq = 0;
let started = false;
const listeners = new Set<() => void>();
let snapshot: { user: CurrentUser; loading: boolean } = { user: defaultUser, loading: true };

function notify() {
  snapshot = { user: cachedUser ?? defaultUser, loading: !resolved };
  listeners.forEach((l) => l());
}

function storedSuperAdminClinic(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = localStorage.getItem(SUPERADMIN_CLINIC_KEY);
    return stored && /^\d+$/.test(stored) ? Number(stored) : null;
  } catch {
    return null;
  }
}

async function resolveUser(): Promise<CurrentUser | null> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user?.email) return null;

  const authEmail = session.user.email.toLowerCase().trim();
  const userId = session.user.id;
  const isSuper = isSuperAdminEmail(authEmail) || authEmail === 'josegabri06@gmail.com';

  const { data: usuarioClinica } = await supabase
    .from('usuarios_clinica')
    .select('id_clinica, rol')
    .eq('user_id', userId)
    .maybeSingle();

  // SuperAdmin: la clínica activa es la elegida en el selector de la barra superior
  if (isSuper || usuarioClinica?.rol === 'superadmin') {
    const selectedClinicId = storedSuperAdminClinic() || usuarioClinica?.id_clinica || 1;
    let clinicName = 'Clínica Principal';
    try {
      const { data: cData } = await supabase
        .from('clinicas')
        .select('nombre_clinica')
        .eq('id_clinica', selectedClinicId)
        .maybeSingle();
      if (cData?.nombre_clinica) clinicName = cData.nombre_clinica;
    } catch {
      // se deja el nombre genérico
    }
    return {
      nombre: 'Jose Gabriel',
      email: authEmail,
      rol: 'SuperAdmin / Director',
      especialidad: 'Dirección Médica & Multi-Clínica',
      inicial: 'J',
      clinicaNombre: clinicName,
      id_trabajador: null,
      id_clinica: selectedClinicId,
      isDoctor: false,
      isAdmin: true,
    };
  }

  const { data: trabajador, error: trabajadorError } = await supabase
    .from('trabajadores_v2')
    .select('id_trabajador, id_clinica, nombre, email, rol, especialidad')
    .eq('email', authEmail)
    .maybeSingle();
  if (trabajadorError) console.error('Error fetching trabajador:', trabajadorError);

  if (trabajador && trabajador.nombre) {
    const rawRole = (trabajador.rol || usuarioClinica?.rol || 'doctor').toLowerCase();
    const isDoc = rawRole.includes('doctor') || rawRole.includes('dentista') || rawRole.includes('especialista');
    const isAdm = rawRole.includes('admin') || rawRole.includes('superadmin') || (!isDoc && rawRole === 'propietario');
    return {
      nombre: trabajador.nombre,
      email: trabajador.email ?? authEmail,
      rol: trabajador.rol ?? (isAdm ? 'Administrador' : 'Doctor'),
      especialidad: trabajador.especialidad ?? '',
      inicial: trabajador.nombre.charAt(0).toUpperCase(),
      id_trabajador: trabajador.id_trabajador,
      id_clinica: trabajador.id_clinica || usuarioClinica?.id_clinica || null,
      isDoctor: isDoc,
      isAdmin: isAdm,
    };
  }

  const displayName =
    session.user.user_metadata?.full_name ?? session.user.user_metadata?.name ?? authEmail.split('@')[0];
  const rawRole = (usuarioClinica?.rol || session.user.user_metadata?.role || 'admin').toLowerCase();
  const isDoc = rawRole.includes('doctor') || rawRole.includes('dentista');
  return {
    nombre: displayName,
    email: authEmail,
    rol: isDoc ? 'Doctor' : 'Administrador',
    especialidad: '',
    inicial: displayName.charAt(0).toUpperCase(),
    id_trabajador: null,
    id_clinica: usuarioClinica?.id_clinica || null,
    isDoctor: isDoc,
    isAdmin: !isDoc,
  };
}

async function refreshUser() {
  const seq = ++fetchSeq;
  try {
    const u = await resolveUser();
    if (seq !== fetchSeq) return; // llegó tarde: hay una petición más reciente
    cachedUser = u;
  } catch (err) {
    console.error('Unexpected error in useCurrentUser:', err);
    if (seq !== fetchSeq) return;
  }
  resolved = true;
  notify();
}

function ensureStarted() {
  if (started || typeof window === 'undefined') return;
  started = true;
  refreshUser();
  window.addEventListener('clinicnova-superadmin-clinic-change', () => refreshUser());
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      fetchSeq++;
      cachedUser = null;
      resolved = true;
      notify();
      return;
    }
    // Supabase no permite llamar a su API dentro de este callback (se bloquea): se aplaza un instante.
    // SIGNED_IN también llega al abrir la app con la sesión guardada; solo se recarga si cambia de usuario.
    if (event === 'USER_UPDATED' || (event === 'SIGNED_IN' && session?.user?.email?.toLowerCase() !== cachedUser?.email)) {
      setTimeout(() => refreshUser(), 0);
    }
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  ensureStarted();
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => snapshot;

export function useCurrentUser() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
