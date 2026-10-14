import { useEffect } from 'react';

/**
 * Listener unificado y "a prueba de fallos" del Meta WhatsApp Embedded Signup.
 *
 * Reglas:
 *  - Acepta mensajes cuyo origen contenga 'facebook.com'.
 *  - Solo procesa mensajes `type === 'WA_EMBEDDED_SIGNUP'`.
 *  - En los eventos de finalización `FINISH` y
 *    `FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING` (Coexistence) captura
 *    directamente `waba_id` y `phone_number_id` del propio evento.
 *  - NO se bloquea por falta de `code`: si hay identificadores, se envía igual.
 *  - Autorrellena los inputs mediante `setWabaId` / `setPhoneNumberId`.
 *  - Notifica al backend de ClinicNova (Vercel) para el aprovisionamiento:
 *    POST https://clinicnovaa.vercel.app/api/whatsapp/onboard con
 *    { waba_id, phone_number_id, clinic_id }.
 */

const META_ONBOARD_ENDPOINT = 'https://clinicnovaa.vercel.app/api/whatsapp/onboard';

/** Eventos de finalización válidos (el segundo es el de Coexistence). */
const FINISH_EVENTS = ['FINISH', 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'];

export interface MetaWhatsAppSignupResult {
  wabaId: string;
  phoneId: string;
  result: unknown;
}

export interface UseMetaWhatsAppSignupParams {
  /** ID de la clínica en Supabase (o null si todavía no existe). */
  clinicId?: number | string | null;
  /** Setter para autorrellenar el Phone Number ID en el formulario. */
  setPhoneNumberId?: (value: string) => void;
  /** Setter para autorrellenar el WABA ID en el formulario. */
  setWabaId?: (value: string) => void;
  /** Callback opcional tras aprovisionar correctamente en el backend. */
  onSuccess?: (data: MetaWhatsAppSignupResult) => void;
}

export function useMetaWhatsAppSignup({
  clinicId,
  setPhoneNumberId,
  setWabaId,
  onSuccess,
}: UseMetaWhatsAppSignupParams) {
  useEffect(() => {
    const handleMetaMessage = async (event: MessageEvent) => {
      // Validar origen de Meta.
      if (!event.origin.includes('facebook.com')) return;

      try {
        let payload = event.data;
        if (typeof payload === 'string') {
          try {
            payload = JSON.parse(payload);
          } catch {
            return;
          }
        }

        if (!payload || payload.type !== 'WA_EMBEDDED_SIGNUP') return;

        const eventName = String(payload.event || '');
        // eslint-disable-next-line no-console
        console.log('[Meta Signup Event]', eventName, payload.data);

        if (!FINISH_EVENTS.includes(eventName)) return;

        // `data` puede venir como objeto o como string JSON.
        const sessionData =
          typeof payload.data === 'string' ? JSON.parse(payload.data) : (payload.data || {});

        const rawWaba = sessionData.waba_id ?? sessionData.wabaId;
        const rawPhone = sessionData.phone_number_id ?? sessionData.phoneNumberId;

        const wabaId = rawWaba ? String(rawWaba) : '';
        const phoneId = rawPhone ? String(rawPhone) : '';

        // eslint-disable-next-line no-console
        console.log('✅ IDs de Meta capturados con éxito:', { wabaId, phoneId });

        // 1. Autorrellenar los inputs del formulario.
        if (phoneId && setPhoneNumberId) setPhoneNumberId(phoneId);
        if (wabaId && setWabaId) setWabaId(wabaId);

        // 2. Notificar al backend de ClinicNova. No se bloquea por falta de code.
        if (wabaId || phoneId) {
          try {
            const response = await fetch(META_ONBOARD_ENDPOINT, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                phoneNumberId: phoneId,
                wabaId,
                clinicId: clinicId || null,
              }),
            });

            const result = await response.json();
            // eslint-disable-next-line no-console
            console.log('🚀 Backend aprovisionado con éxito:', result);

            if (onSuccess) onSuccess({ wabaId, phoneId, result });
          } catch (apiErr) {
            // eslint-disable-next-line no-console
            console.error('[Meta Signup] Error notificando al backend:', apiErr);
          }
        }
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('[Meta Signup] Error procesando mensaje:', err);
      }
    };

    window.addEventListener('message', handleMetaMessage);
    return () => window.removeEventListener('message', handleMetaMessage);
  }, [clinicId, setPhoneNumberId, setWabaId, onSuccess]);
}