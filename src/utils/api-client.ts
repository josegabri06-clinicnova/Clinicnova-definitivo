import { supabase } from '@/lib/supabase';

/**
 * fetch autenticado para las APIs del panel: añade el token de Supabase,
 * la clínica elegida por el SuperAdmin y el perfil con PIN activo (para el registro de accesos).
 */
export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const { data: { session } } = await supabase.auth.getSession();
  const headers = new Headers(init.headers || {});
  if (session?.access_token) headers.set('Authorization', `Bearer ${session.access_token}`);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  if (typeof window !== 'undefined') {
    try {
      const selectedClinic = localStorage.getItem('clinicnova_superadmin_selected_clinic_id');
      if (selectedClinic && /^\d+$/.test(selectedClinic)) headers.set('x-clinic-id', selectedClinic);
      const rawProfile = sessionStorage.getItem('clinicnova_active_profile') || localStorage.getItem('clinicnova_active_profile');
      if (rawProfile) {
        const profile = JSON.parse(rawProfile);
        const name = profile?.displayName || profile?.nombre;
        if (name) headers.set('x-profile-name', encodeURIComponent(String(name)).slice(0, 120));
        // Perfil firmado por el servidor al entrar con PIN (lo exigen las acciones de dirección)
        if (profile?.token) headers.set('x-profile-token', String(profile.token));
      }
    } catch {
      // almacenamiento no disponible: se continúa sin cabeceras opcionales
    }
  }

  return fetch(input, { ...init, headers });
}

/** Registra en el log de accesos (RGPD) que el usuario ha consultado datos de un paciente. No bloquea la UI. */
export function logAccess(accion: string, entidad: string, entidadId: string | number, detalle?: Record<string, unknown>) {
  apiFetch('/api/audit', {
    method: 'POST',
    body: JSON.stringify({ accion, entidad, entidad_id: String(entidadId), detalle: detalle || {} }),
  }).catch(() => {
    // el registro nunca debe romper la navegación
  });
}
