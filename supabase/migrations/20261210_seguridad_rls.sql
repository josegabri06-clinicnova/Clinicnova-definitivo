-- ==============================================================================
-- CLINICNOVA · Blindaje de la base de datos (aislamiento entre clínicas)
-- Ejecutar una sola vez en el SQL Editor de Supabase, DESPUÉS de desplegar el código de
-- la misma versión. Es idempotente (se puede repetir sin efectos secundarios).
--
-- Qué hace:
--   0. Diagnóstico: qué tablas tienen RLS y qué políticas hay (ejecutar antes y después).
--   1. Membresía de clínica más estricta: el correo solo cuenta si está verificado y, si el
--      usuario tiene MFA, la sesión debe haber pasado el segundo factor (aal2).
--   2. Historial clínico en su propia tabla con id_clinica (antes estaba en configuracion_app,
--      una tabla sin clínica que no se podía aislar).
--   3. RLS en TODAS las tablas con datos: cada usuario solo ve y cambia los datos de su clínica.
--      Se borran las políticas anteriores de esas tablas (p. ej. «Enable read access for all»).
--   4. Tablas que solo usa el servidor (bot_sessions, configuracion_app...): sin acceso desde
--      el navegador.
--   5. Límite de peticiones compartido para las rutas públicas.
--
-- El servidor (APIs, bot, crons) usa la service role key y no se ve afectado por RLS.
-- ==============================================================================


-- ------------------------------------------------------------------------------
-- 0. DIAGNÓSTICO (solo lectura). Ejecuta esto primero y guarda el resultado.
-- ------------------------------------------------------------------------------
-- SELECT c.relname AS tabla, c.relrowsecurity AS rls_activo,
--        (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS politicas,
--        has_table_privilege('anon', c.oid, 'SELECT') AS anon_puede_leer
-- FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
-- WHERE n.nspname = 'public' AND c.relkind = 'r'
-- ORDER BY rls_activo, tabla;
--
-- SELECT tablename, policyname, roles, cmd, qual FROM pg_policies WHERE schemaname = 'public' ORDER BY tablename;


-- ------------------------------------------------------------------------------
-- 1. Clínicas del usuario autenticado (usada por todas las políticas)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.clinicnova_sesion_valida()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  -- Con MFA activado, la sesión tiene que haber pasado el segundo factor
  SELECT coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      OR NOT EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = auth.uid() AND f.status = 'verified');
$$;

CREATE OR REPLACE FUNCTION public.clinicnova_email_verificado()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  -- Correo del usuario solo si lo ha confirmado (si no, cadena vacía: no da acceso a nada)
  SELECT coalesce((SELECT lower(u.email) FROM auth.users u
                   WHERE u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL), '');
$$;

CREATE OR REPLACE FUNCTION public.clinicnova_user_clinic_ids()
RETURNS SETOF BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT x.id FROM (
    SELECT uc.id_clinica::BIGINT AS id FROM usuarios_clinica uc WHERE uc.user_id = auth.uid()
    UNION
    SELECT t.id_clinica::BIGINT FROM trabajadores_v2 t
    WHERE public.clinicnova_email_verificado() <> '' AND lower(t.email) = public.clinicnova_email_verificado()
    UNION
    SELECT c.id_clinica::BIGINT FROM clinicas c
    WHERE EXISTS (SELECT 1 FROM usuarios_clinica s WHERE s.user_id = auth.uid() AND s.rol = 'superadmin')
       OR public.clinicnova_email_verificado() IN ('josegabri06@gmail.com', 'xtechconsultantit@gmail.com')
  ) x
  WHERE auth.uid() IS NOT NULL AND public.clinicnova_sesion_valida();
$$;

CREATE OR REPLACE FUNCTION public.clinicnova_es_superadmin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND public.clinicnova_sesion_valida() AND (
    EXISTS (SELECT 1 FROM usuarios_clinica s WHERE s.user_id = auth.uid() AND s.rol = 'superadmin')
    OR public.clinicnova_email_verificado() IN ('josegabri06@gmail.com', 'xtechconsultantit@gmail.com')
  );
$$;

REVOKE ALL ON FUNCTION public.clinicnova_sesion_valida() FROM anon;
REVOKE ALL ON FUNCTION public.clinicnova_email_verificado() FROM anon;
REVOKE ALL ON FUNCTION public.clinicnova_user_clinic_ids() FROM anon;
REVOKE ALL ON FUNCTION public.clinicnova_es_superadmin() FROM anon;


-- ------------------------------------------------------------------------------
-- 2. Historial clínico y documentos del paciente, con su clínica
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS expedientes_clinicos (
  id_cliente BIGINT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('expediente', 'documentos')),
  id_clinica BIGINT NOT NULL,
  datos JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID,
  PRIMARY KEY (id_cliente, tipo)
);
CREATE INDEX IF NOT EXISTS idx_expedientes_clinica ON expedientes_clinicos(id_clinica);

-- Copia de los datos antiguos (configuracion_app) a la tabla nueva, con la clínica del paciente.
-- No borra nada de configuracion_app: ver el paso final (opcional) al pie del fichero.
INSERT INTO expedientes_clinicos (id_cliente, tipo, id_clinica, datos, updated_at)
SELECT cl.id_cliente,
       CASE WHEN ca.clave LIKE 'paciente_expediente_%' THEN 'expediente' ELSE 'documentos' END,
       cl.id_clinica,
       ca.valor::jsonb,
       NOW()
FROM configuracion_app ca
JOIN clientes cl
  ON cl.id_cliente::TEXT = regexp_replace(ca.clave, '^paciente_(expediente|docs)_', '')
WHERE (ca.clave ~ '^paciente_expediente_[0-9]+$' OR ca.clave ~ '^paciente_docs_[0-9]+$')
  AND cl.id_clinica IS NOT NULL
  AND ca.valor IS NOT NULL AND ca.valor <> ''
  AND left(ltrim(ca.valor), 1) IN ('{', '[')
ON CONFLICT (id_cliente, tipo) DO NOTHING;


-- ------------------------------------------------------------------------------
-- 3. RLS por clínica en las tablas con datos
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  t RECORD;
  pol RECORD;
  -- tabla, columna con el id de la clínica, ¿pueden crear/borrar filas los miembros?
  tablas TEXT[][] := ARRAY[
    ARRAY['clientes',                  'id_clinica', 'si'],
    ARRAY['citas_generadas_v2',        'id_clinica', 'si'],
    ARRAY['facturas',                  'id_clinica', 'si'],
    ARRAY['trabajadores_v2',           'id_clinica', 'si'],
    ARRAY['presupuestos',              'id_clinica', 'si'],
    ARRAY['expedientes_clinicos',      'id_clinica', 'no'],
    ARRAY['whatsapp_conversations',    'client_id',  'no'],
    ARRAY['whatsapp_client_templates', 'client_id',  'no'],
    ARRAY['whatsapp_client_flows',     'client_id',  'no']
  ];
  i INT;
  tabla TEXT;
  col TEXT;
  escritura TEXT;
BEGIN
  FOR i IN 1 .. array_length(tablas, 1) LOOP
    tabla := tablas[i][1]; col := tablas[i][2]; escritura := tablas[i][3];

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = tabla AND column_name = col) THEN
      RAISE NOTICE 'Se omite %: no existe o no tiene la columna %', tabla, col;
      CONTINUE;
    END IF;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tabla);
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tabla LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', pol.policyname, tabla);
    END LOOP;
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', tabla);

    IF escritura = 'si' THEN
      EXECUTE format(
        'CREATE POLICY cn_clinica ON public.%I FOR ALL TO authenticated
           USING (%I IN (SELECT public.clinicnova_user_clinic_ids()))
           WITH CHECK (%I IN (SELECT public.clinicnova_user_clinic_ids()))', tabla, col, col);
    ELSE
      -- Solo lectura desde el navegador: las escrituras las hace el servidor
      EXECUTE format(
        'CREATE POLICY cn_clinica_lectura ON public.%I FOR SELECT TO authenticated
           USING (%I IN (SELECT public.clinicnova_user_clinic_ids()))', tabla, col);
      EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON public.%I FROM authenticated', tabla);
    END IF;
  END LOOP;

  -- clinicas: los miembros ven y editan la suya; crear y borrar clínicas, solo el superadmin
  IF to_regclass('public.clinicas') IS NOT NULL THEN
    ALTER TABLE public.clinicas ENABLE ROW LEVEL SECURITY;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'clinicas' LOOP
      EXECUTE format('DROP POLICY %I ON public.clinicas', pol.policyname);
    END LOOP;
    REVOKE ALL ON public.clinicas FROM anon;
    CREATE POLICY cn_clinica_ver ON public.clinicas FOR SELECT TO authenticated
      USING (id_clinica IN (SELECT public.clinicnova_user_clinic_ids()));
    CREATE POLICY cn_clinica_editar ON public.clinicas FOR UPDATE TO authenticated
      USING (id_clinica IN (SELECT public.clinicnova_user_clinic_ids()))
      WITH CHECK (id_clinica IN (SELECT public.clinicnova_user_clinic_ids()));
    CREATE POLICY cn_clinica_crear ON public.clinicas FOR INSERT TO authenticated
      WITH CHECK (public.clinicnova_es_superadmin());
    CREATE POLICY cn_clinica_borrar ON public.clinicas FOR DELETE TO authenticated
      USING (public.clinicnova_es_superadmin());
  END IF;

  -- usuarios_clinica: cada usuario ve sus filas (y el superadmin todas). Nadie se asigna una
  -- clínica desde el navegador: lo hace el servidor al invitar al equipo.
  IF to_regclass('public.usuarios_clinica') IS NOT NULL THEN
    ALTER TABLE public.usuarios_clinica ENABLE ROW LEVEL SECURITY;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'usuarios_clinica' LOOP
      EXECUTE format('DROP POLICY %I ON public.usuarios_clinica', pol.policyname);
    END LOOP;
    REVOKE ALL ON public.usuarios_clinica FROM anon;
    REVOKE INSERT, UPDATE, DELETE ON public.usuarios_clinica FROM authenticated;
    CREATE POLICY cn_usuarios_ver ON public.usuarios_clinica FOR SELECT TO authenticated
      USING (user_id = auth.uid() OR public.clinicnova_es_superadmin());
  END IF;
END $$;

-- audit_log: además de la política de lectura existente, que nadie del navegador escriba
REVOKE INSERT, UPDATE, DELETE ON audit_log FROM authenticated;
REVOKE ALL ON audit_log FROM anon;


-- ------------------------------------------------------------------------------
-- 4. Tablas que solo usa el servidor: sin acceso desde el navegador
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  tabla TEXT;
  pol RECORD;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['bot_sessions', 'configuracion_app', 'pines_acceso', 'rate_limits',
                             -- tablas antiguas que el código ya no usa
                             'citas_generadas', 'trabajadores', 'conversaciones_clientes', 'conversaciones_clientes_v2'] LOOP
    IF to_regclass('public.' || tabla) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tabla);
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tabla LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', pol.policyname, tabla);
    END LOOP;
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', tabla);
  END LOOP;
END $$;


-- ------------------------------------------------------------------------------
-- 5. Límite de peticiones (rutas públicas: portal, reservas, presupuestos, PIN)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rate_limits (
  clave TEXT PRIMARY KEY,
  contador INT NOT NULL DEFAULT 0,
  ventana_hasta TIMESTAMPTZ NOT NULL
);
ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rate_limits FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.clinicnova_rate_limit(p_clave TEXT, p_max INT, p_ventana_seg INT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  n INT;
BEGIN
  INSERT INTO rate_limits AS r (clave, contador, ventana_hasta)
  VALUES (p_clave, 1, NOW() + make_interval(secs => p_ventana_seg))
  ON CONFLICT (clave) DO UPDATE
    SET contador = CASE WHEN r.ventana_hasta < NOW() THEN 1 ELSE r.contador + 1 END,
        ventana_hasta = CASE WHEN r.ventana_hasta < NOW() THEN NOW() + make_interval(secs => p_ventana_seg) ELSE r.ventana_hasta END
  RETURNING contador INTO n;

  -- Limpieza ocasional de contadores caducados
  IF random() < 0.01 THEN
    DELETE FROM rate_limits WHERE ventana_hasta < NOW() - INTERVAL '1 hour';
  END IF;
  RETURN n <= p_max;
END;
$$;
REVOKE ALL ON FUNCTION public.clinicnova_rate_limit(TEXT, INT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.clinicnova_rate_limit(TEXT, INT, INT) TO service_role;


-- ------------------------------------------------------------------------------
-- 6. (OPCIONAL, cuando hayas comprobado que el historial clínico se ve bien en el panel)
--    Borrar la copia antigua del historial en configuracion_app.
-- ------------------------------------------------------------------------------
-- DELETE FROM configuracion_app WHERE clave ~ '^paciente_(expediente|docs)_[0-9]+$';
