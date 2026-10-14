import React, { createContext, useContext, useState, useEffect } from 'react';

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

interface DoctorSessionContextType {
  activeDoctor: DoctorProfile | null;
  isDoctorMode: boolean;
  enterDoctorWithPin: (id_trabajador: number, pin: string) => Promise<{ success: boolean; error?: string }>;
  impersonateDoctor: (doctor: DoctorProfile) => void;
  exitDoctorMode: () => void;
}

const DoctorSessionContext = createContext<DoctorSessionContextType>({
  activeDoctor: null,
  isDoctorMode: false,
  enterDoctorWithPin: async () => ({ success: false }),
  impersonateDoctor: () => {},
  exitDoctorMode: () => {},
});

const STORAGE_KEY = 'clinicnova_doctor_session';

export const DoctorSessionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeDoctor, setActiveDoctor] = useState<DoctorProfile | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const stored = sessionStorage.getItem(STORAGE_KEY) || localStorage.getItem(STORAGE_KEY);
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  const isDoctorMode = Boolean(activeDoctor);

  const enterDoctorWithPin = async (id_trabajador: number, pin: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/clinicas/equipo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify_pin',
          id_trabajador,
          pin,
        }),
      });

      const data = await res.json();
      if (data.success && data.doctor) {
        const docProfile: DoctorProfile = {
          id_trabajador: data.doctor.id_trabajador,
          nombre: data.doctor.nombre,
          displayName: data.doctor.displayName || (data.doctor.nombre.startsWith('Dr') ? data.doctor.nombre : `Dr. ${data.doctor.nombre}`),
          especialidad: data.doctor.especialidad || 'Odontología General',
          palette: data.doctor.palette,
        };

        setActiveDoctor(docProfile);
        try {
          sessionStorage.setItem(STORAGE_KEY, JSON.stringify(docProfile));
        } catch {}
        return { success: true };
      } else {
        return { success: false, error: data.error || 'PIN incorrecto. Debe tener 4 dígitos.' };
      }
    } catch (err: any) {
      return { success: false, error: err.message || 'Error al verificar PIN' };
    }
  };

  const impersonateDoctor = (doctor: DoctorProfile) => {
    const docProfile: DoctorProfile = {
      id_trabajador: doctor.id_trabajador,
      nombre: doctor.nombre,
      displayName: doctor.displayName || (doctor.nombre.startsWith('Dr') ? doctor.nombre : `Dr. ${doctor.nombre}`),
      especialidad: doctor.especialidad || 'Odontología General',
      palette: doctor.palette,
    };
    setActiveDoctor(docProfile);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(docProfile));
    } catch {}
  };

  const exitDoctorMode = () => {
    setActiveDoctor(null);
    try {
      sessionStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(STORAGE_KEY);
    } catch {}
  };

  return (
    <DoctorSessionContext.Provider
      value={{
        activeDoctor,
        isDoctorMode,
        enterDoctorWithPin,
        impersonateDoctor,
        exitDoctorMode,
      }}
    >
      {children}
    </DoctorSessionContext.Provider>
  );
};

export const useDoctorSession = () => useContext(DoctorSessionContext);
