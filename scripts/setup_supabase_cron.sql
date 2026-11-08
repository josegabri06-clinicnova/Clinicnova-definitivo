-- ==============================================================================
-- CLINICNOVA / CONFIGURACIÓN DE CRON AUTOMÁTICO EN SUPABASE (pg_cron + pg_net)
-- Sustituye a los workflows de n8n para ejecutarse cada 30 minutos sin coste.
-- ==============================================================================

-- 1. Habilitar las extensiones oficiales en Supabase
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 2. Eliminar programación previa si existe (evita duplicados)
DO $$
BEGIN
  PERFORM cron.unschedule('clinicnova-recordatorios-30m');
EXCEPTION WHEN OTHERS THEN
  -- Ignorar error si el cron no existía previamente
END $$;

-- 3. Programar la invocación cada 30 minutos hacia tu API en producción
-- Cada 30 minutos (en minuto 0 y 30) PostgreSQL enviará un POST seguro con el Bearer token
SELECT cron.schedule(
  'clinicnova-recordatorios-30m',
  '*/30 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://clinic-nova.com/api/cron/reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer clinicnova_cron_sec_8f93a7c2e1b40d659a72e8f1'
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ==============================================================================
-- CONSULTAS ÚTILES PARA COMPROBAR EL ESTADO DEL CRON EN CUALQUIER MOMENTO
-- ==============================================================================

-- A. Ver los jobs programados activos:
-- SELECT * FROM cron.job;

-- B. Ver el historial de las últimas 10 ejecuciones y respuestas:
-- SELECT jobid, runid, job_pid, database, username, command, status, return_message, start_time, end_time
-- FROM cron.job_run_details
-- ORDER BY start_time DESC
-- LIMIT 10;

-- C. En caso de querer pausarlo o eliminarlo en el futuro:
-- SELECT cron.unschedule('clinicnova-recordatorios-30m');

