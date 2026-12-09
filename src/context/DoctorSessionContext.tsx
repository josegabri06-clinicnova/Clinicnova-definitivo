import React, { createContext, useContext, useState, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { apiFetch } from '@/utils/api-client';

export interface ActiveProfile {
  type: 'admin' | 'doctor';
  id?: number;
  nombre: string;
  displayName: string;
  especialidad?: string;
  rol?: string;
  email?: string;
  /** Perfil firmado por el servidor al entrar con PIN (12 h). */
  token?: string;
  palette?: {
    dot: string;
    bg: string;
    text: string;
    border: string;
    badge: string;
  };
}

export interface DoctorProfile {
  id_trabajador: number;
  nombre: string;
  displayName?: string;
  especialidad: string;
  pin?: string;
  email?: string;
  telefono?: string;
  palette?: {
    dot: string;
    bg: string;
    text: string;
    border: string;
    badge: string;
  };
}

export interface ResultadoPin {
  success: boolean;
  error?: string;
  /** El perfil todavía no tiene PIN creado. */
  sinPin?: boolean;
  /** Minutos de bloqueo por demasiados intentos. */
  bloqueadoMinutos?: number;
  /** Intentos que quedan antes del bloqueo. */
  quedan?: number;
  migracionPendiente?: boolean;
}

interface DoctorSessionContextType {
  activeProfile: ActiveProfile | null;
  activeDoctor: DoctorProfile | null;
  isAdminMode: boolean;
  isDoctorMode: boolean;
  enterDoctorWithPin: (id_trabajador: number, pin: string) => Promise<ResultadoPin>;
  enterAdminWithPin: (pin: string) => Promise<ResultadoPin>;
  enterAdminWithPassword: (password: string) => Promise<ResultadoPin>;
  impersonateDoctor: (doctor: DoctorProfile) => void;
  lockProfile: () => void;
  exitDoctorMode: () => void;
  logoutClinic: () => Promise<void>;
}

const DoctorSessionContext = createContext<DoctorSessionContextType>({
  activeProfile: null,
  activeDoctor: null,
  isAdminMode: false,
  isDoctorMode: false,
  enterDoctorWithPin: async () => ({ success: false }),
  enterAdminWithPin: async () => ({ success: false }),
  enterAdminWithPassword: async () => ({ success: false }),
  impersonateDoctor: () => {},
  lockProfile: () => {},
  exitDoctorMode: () => {},
  logoutClinic: async () => {},
});

const PROFILE_STORAGE_KEY = 'clinicnova_active_profile';
const DOCTOR_LEGACY_KEY = 'clinicnova_doctor_session';

export const DoctorSessionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeProfile, setActiveProfile] = useState<ActiveProfile | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const stored = sessionStorage.getItem(PROFILE_STORAGE_KEY) || localStorage.getItem(PROFILE_STORAGE_KEY);
      if (stored) return JSON.parse(stored);
      // Respaldo de compatibilidad con versión anterior de doctor
      const legacyDoc = sessionStorage.getItem(DOCTOR_LEGACY_KEY) || localStorage.getItem(DOCTOR_LEGACY_KEY);
      if (legacyDoc) {
        const d = JSON.parse(legacyDoc);
        return {
          type: 'doctor',
          id: d.id_trabajador,
          nombre: d.nombre,
          displayName: d.displayName || d.nombre,
          especialidad: d.especialidad,
          palette: d.palette,
        };
      }
      return null;
    } catch {
      return null;
    }
  });

  const [activeDoctor, setActiveDoctor] = useState<DoctorProfile | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const storedProfile = sessionStorage.getItem(PROFILE_STORAGE_KEY) || localStorage.getItem(PROFILE_STORAGE_KEY);
      if (storedProfile) {
        const parsed = JSON.parse(storedProfile);
        if (parsed.type === 'doctor' && parsed.id) {
          return {
            id_trabajador: parsed.id,
            nombre: parsed.nombre,
            displayName: parsed.displayName,
            especialidad: parsed.especialidad || 'Odontología General',
            palette: parsed.palette,
          };
        }
      }
      const storedDoc = sessionStorage.getItem(DOCTOR_LEGACY_KEY) || localStorage.getItem(DOCTOR_LEGACY_KEY);
      return storedDoc ? JSON.parse(storedDoc) : null;
    } catch {
      return null;
    }
  });

  const isAdminMode = activeProfile?.type === 'admin';
  const isDoctorMode = activeProfile?.type === 'doctor' || Boolean(activeDoctor);

  /** Guarda el perfil devuelto por el servidor (con su token firmado). */
  const aplicarPerfil = (perfil: ActiveProfile) => {
    setActiveProfile(perfil);
    const doc: DoctorProfile | null = perfil.type === 'doctor' && perfil.id
      ? {
          id_trabajador: perfil.id,
          nombre: perfil.nombre,
          displayName: perfil.displayName,
          especialidad: perfil.especialidad || 'Odontología general',
          palette: perfil.palette,
        }
      : null;
    setActiveDoctor(doc);
    try {
      sessionStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(perfil));
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(perfil));
      if (doc) {
        sessionStorage.setItem(DOCTOR_LEGACY_KEY, JSON.stringify(doc));
        localStorage.setItem(DOCTOR_LEGACY_KEY, JSON.stringify(doc));
      } else {
        sessionStorage.removeItem(DOCTOR_LEGACY_KEY);
        localStorage.removeItem(DOCTOR_LEGACY_KEY);
      }
    } catch {
      // almacenamiento no disponible
    }
  };

  const llamarPerfiles = async (cuerpo: Record<string, unknown>): Promise<ResultadoPin> => {
    try {
      const res = await apiFetch('/api/perfiles', { method: 'POST', body: JSON.stringify(cuerpo) });
      const data = await res.json();
      if (data.success && data.perfil) {
        aplicarPerfil(data.perfil as ActiveProfile);
        return { success: true, migracionPendiente: Boolean(data.migracionPendiente) };
      }
      return {
        success: false,
        error: data.error || 'No se pudo comprobar el PIN.',
        sinPin: Boolean(data.sinPin),
        bloqueadoMinutos: data.bloqueadoMinutos,
        quedan: data.quedan,
      };
    } catch {
      return { success: false, error: 'Sin conexión. Comprueba internet e inténtalo de nuevo.' };
    }
  };

  const enterAdminWithPin = (pin: string) => llamarPerfiles({ accion: 'entrar_director', pin: String(pin || '').trim() });
  const enterAdminWithPassword = (password: string) => llamarPerfiles({ accion: 'entrar_director_password', password });
  const enterDoctorWithPin = (id_trabajador: number, pin: string) =>
    llamarPerfiles({ accion: 'entrar_doctor', id_trabajador, pin: String(pin || '').trim() });

  const impersonateDoctor = (doctor: DoctorProfile) => {
    const prof: ActiveProfile = {
      type: 'doctor',
      id: doctor.id_trabajador,
      nombre: doctor.nombre,
      displayName: doctor.displayName || (doctor.nombre.startsWith('Dr') ? doctor.nombre : `Dr. ${doctor.nombre}`),
      especialidad: doctor.especialidad || 'Odontología General',
      palette: doctor.palette,
      rol: 'doctor',
    };
    setActiveProfile(prof);
    setActiveDoctor(doctor);
    try {
      sessionStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(prof));
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(prof));
      sessionStorage.setItem(DOCTOR_LEGACY_KEY, JSON.stringify(doctor));
      localStorage.setItem(DOCTOR_LEGACY_KEY, JSON.stringify(doctor));
    } catch {}
  };

  const lockProfile = useCallback(() => {
    setActiveProfile(null);
    setActiveDoctor(null);
    try {
      sessionStorage.removeItem(PROFILE_STORAGE_KEY);
      sessionStorage.removeItem(DOCTOR_LEGACY_KEY);
      localStorage.removeItem(PROFILE_STORAGE_KEY);
      localStorage.removeItem(DOCTOR_LEGACY_KEY);
    } catch {}
  }, []);

  const logoutClinic = async () => {
    lockProfile();
    try {
      await supabase.auth.signOut();
    } catch (e) {
      console.error('Error al cerrar sesión de clínica:', e);
    }
  };

  return (
    <DoctorSessionContext.Provider
      value={{
        activeProfile,
        activeDoctor,
        isAdminMode,
        isDoctorMode,
        enterDoctorWithPin,
        enterAdminWithPin,
        enterAdminWithPassword,
        impersonateDoctor,
        lockProfile,
        exitDoctorMode: lockProfile,
        logoutClinic,
      }}
    >
      {children}
    </DoctorSessionContext.Provider>
  );
};

export const useDoctorSession = () => useContext(DoctorSessionContext);
