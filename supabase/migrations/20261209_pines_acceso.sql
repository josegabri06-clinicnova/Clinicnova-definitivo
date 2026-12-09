-- ============================================================================
-- PIN de acceso del terminal de la clínica (Director General y doctores)
-- ----------------------------------------------------------------------------
-- Los PIN se guardan cifrados (scrypt) en una tabla que SOLO puede leer el
-- servidor: RLS activado y sin políticas. Un PIN de 4 cifras cifrado se puede
-- adivinar probando las 10.000 combinaciones, así que nunca debe ser legible
-- desde el navegador.
--   tipo = 'director'  → id_perfil = 0
--   tipo = 'doctor'    → id_perfil = trabajadores_v2.id_trabajador
-- ============================================================================

CREATE TABLE IF NOT EXISTS pines_acceso (
  id_clinica      BIGINT      NOT NULL,
  tipo            TEXT        NOT NULL CHECK (tipo IN ('director', 'doctor')),
  id_perfil       BIGINT      NOT NULL DEFAULT 0,
  hash            TEXT,
  intentos        INT         NOT NULL DEFAULT 0,
  bloqueado_hasta TIMESTAMPTZ,
  actualizado_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id_clinica, tipo, id_perfil)
);

ALTER TABLE pines_acceso ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pines_acceso FROM anon, authenticated;
-- Sin políticas a propósito: solo la clave de servicio (API del servidor) puede leer o escribir.
