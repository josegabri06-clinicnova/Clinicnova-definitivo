-- ==============================================================================
-- CLINICNOVA · Presupuestos con seguimiento, registro de accesos (RGPD) y asistente IA
-- Ejecutar una sola vez en el SQL Editor de Supabase. Es idempotente.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. Función auxiliar: clínicas a las que pertenece el usuario autenticado
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.clinicnova_user_clinic_ids()
RETURNS SETOF BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT uc.id_clinica::BIGINT FROM usuarios_clinica uc WHERE uc.user_id = auth.uid()
  UNION
  SELECT t.id_clinica::BIGINT FROM trabajadores_v2 t
  WHERE lower(t.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  UNION
  SELECT c.id_clinica::BIGINT FROM clinicas c
  WHERE EXISTS (SELECT 1 FROM usuarios_clinica s WHERE s.user_id = auth.uid() AND s.rol = 'superadmin')
     OR lower(coalesce(auth.jwt() ->> 'email', '')) IN ('josegabri06@gmail.com', 'xtechconsultantit@gmail.com');
$$;

-- ------------------------------------------------------------------------------
-- 1. PRESUPUESTOS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS presupuestos (
  id BIGSERIAL PRIMARY KEY,
  id_clinica BIGINT NOT NULL,
  id_cliente BIGINT,
  numero TEXT,
  paciente_nombre TEXT NOT NULL,
  paciente_telefono TEXT NOT NULL,
  doctor_nombre TEXT,
  titulo TEXT NOT NULL DEFAULT 'Plan de tratamiento',
  lineas JSONB NOT NULL DEFAULT '[]'::jsonb,         -- [{concepto, cantidad, precio_unitario, descuento_pct}]
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  descuento_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  total NUMERIC(12,2) NOT NULL DEFAULT 0,
  financiacion_texto TEXT,                           -- p. ej. "Hasta 12 meses sin intereses"
  notas_paciente TEXT,
  notas_internas TEXT,
  estado TEXT NOT NULL DEFAULT 'borrador'
    CHECK (estado IN ('borrador','enviado','visto','aceptado','rechazado','caducado')),
  token TEXT NOT NULL UNIQUE,
  valido_hasta DATE,
  enviado_at TIMESTAMPTZ,
  visto_at TIMESTAMPTZ,
  respondido_at TIMESTAMPTZ,
  aceptacion_nombre TEXT,                            -- nombre escrito por el paciente al aceptar
  aceptacion_ip TEXT,
  aceptacion_user_agent TEXT,
  motivo_rechazo TEXT,
  recordatorios_enviados INT NOT NULL DEFAULT 0,
  ultimo_recordatorio_at TIMESTAMPTZ,
  proximo_recordatorio_at TIMESTAMPTZ,
  creado_por TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_presupuestos_clinica_estado ON presupuestos(id_clinica, estado);
CREATE INDEX IF NOT EXISTS idx_presupuestos_recordatorio ON presupuestos(estado, proximo_recordatorio_at);
CREATE INDEX IF NOT EXISTS idx_presupuestos_cliente ON presupuestos(id_cliente);

ALTER TABLE presupuestos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS presupuestos_miembros ON presupuestos;
CREATE POLICY presupuestos_miembros ON presupuestos
  FOR ALL TO authenticated
  USING (id_clinica IN (SELECT public.clinicnova_user_clinic_ids()))
  WITH CHECK (id_clinica IN (SELECT public.clinicnova_user_clinic_ids()));
-- El paciente NO accede a la tabla: la página pública pasa por la API del servidor (service role).

-- ------------------------------------------------------------------------------
-- 2. REGISTRO DE ACCESOS Y ACCIONES (RGPD · art. 32 y datos de salud art. 9)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY,
  id_clinica BIGINT,
  user_id UUID,
  user_email TEXT,
  perfil TEXT,                 -- perfil con PIN activo (admin / nombre del doctor)
  accion TEXT NOT NULL,        -- 'ver_ficha_paciente', 'ver_historial', 'crear_presupuesto', 'login', 'mfa_activado'...
  entidad TEXT,                -- 'paciente', 'presupuesto', 'historial', 'sesion'
  entidad_id TEXT,
  detalle JSONB DEFAULT '{}'::jsonb,
  ip TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_clinica_fecha ON audit_log(id_clinica, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_entidad ON audit_log(entidad, entidad_id);

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;

-- Solo lectura para miembros de la clínica; las escrituras se hacen desde el servidor.
DROP POLICY IF EXISTS audit_log_lectura ON audit_log;
CREATE POLICY audit_log_lectura ON audit_log
  FOR SELECT TO authenticated
  USING (id_clinica IN (SELECT public.clinicnova_user_clinic_ids()));

-- El registro es de solo inserción: nadie (salvo service role) puede modificarlo ni borrarlo.
REVOKE UPDATE, DELETE ON audit_log FROM authenticated, anon;

-- ------------------------------------------------------------------------------
-- 3. ASISTENTE IA DEL BOT (desactivado por defecto en cada clínica)
-- ------------------------------------------------------------------------------
ALTER TABLE clinicas ADD COLUMN IF NOT EXISTS asistente_ia_activo BOOLEAN DEFAULT false;
ALTER TABLE clinicas ADD COLUMN IF NOT EXISTS asistente_ia_info TEXT;          -- precios orientativos, aseguradoras, parking, idiomas...
ALTER TABLE clinicas ADD COLUMN IF NOT EXISTS asistente_ia_derivar_minutos INT DEFAULT 240;
