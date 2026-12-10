-- ============================================================================
-- Cumplimiento legal: preferencias de comunicación de pacientes y solicitudes de demo
-- ----------------------------------------------------------------------------
-- pacientes_comunicaciones: cuándo se dio al paciente el aviso de privacidad / IA por
--   WhatsApp (art. 13 RGPD, art. 50 Reglamento de IA) y si pidió BAJA de los mensajes
--   opcionales (revisiones, reseñas; art. 21 LSSI-CE). Mientras esta tabla no exista,
--   el bot NO envía recordatorios de revisión ni solicitudes de reseña.
-- leads_web: solicitudes de demo del formulario de la web (antes se perdían).
-- Ambas solo accesibles por el servidor: RLS activado y sin políticas.
-- ============================================================================

CREATE TABLE IF NOT EXISTS pacientes_comunicaciones (
  telefono            TEXT        NOT NULL,
  id_clinica          BIGINT      NOT NULL,
  aviso_privacidad_at TIMESTAMPTZ,
  baja_comercial_at   TIMESTAMPTZ,
  actualizado_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (telefono, id_clinica)
);

ALTER TABLE pacientes_comunicaciones ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pacientes_comunicaciones FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS leads_web (
  id                 BIGSERIAL   PRIMARY KEY,
  nombre             TEXT        NOT NULL,
  email              TEXT        NOT NULL,
  telefono           TEXT        NOT NULL,
  origen             TEXT,
  version_privacidad TEXT,
  creado_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE leads_web ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON leads_web FROM anon, authenticated;

-- Conservación: las solicitudes de demo que no acaban en contrato se borran a los 12 meses
-- (política de privacidad). Ejecutar periódicamente o programar con pg_cron:
--   DELETE FROM leads_web WHERE creado_at < now() - interval '12 months';
