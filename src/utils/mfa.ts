import { supabase } from '@/lib/supabase';

/**
 * Devuelve el factor TOTP pendiente de verificar si el usuario tiene la verificación en dos pasos
 * activada y su sesión actual todavía no la ha superado (AAL1 → AAL2). null si no hace falta.
 */
export async function getPendingMfaFactorId(): Promise<string | null> {
  try {
    const { data: aal, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error || !aal) return null;
    if (aal.nextLevel !== 'aal2' || aal.currentLevel === 'aal2') return null;
    const { data: factors } = await supabase.auth.mfa.listFactors();
    const totp = factors?.totp?.find((f) => f.status === 'verified');
    return totp?.id ?? null;
  } catch {
    return null;
  }
}

/** Verifica un código de 6 dígitos de la app de autenticación para el factor indicado. */
export async function verifyMfaCode(factorId: string, code: string): Promise<{ ok: boolean; error?: string }> {
  const clean = code.replace(/\D/g, '');
  if (clean.length !== 6) return { ok: false, error: 'El código tiene 6 dígitos.' };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: clean });
  if (error) return { ok: false, error: 'Código incorrecto o caducado. Prueba con el código actual de tu app.' };
  return { ok: true };
}
