-- ==============================================================================
-- CLINICNOVA · Bucket «facturas» privado (facturas y documentos de pacientes)
-- Ejecutar en el SQL Editor de Supabase DESPUÉS de desplegar el código de la misma versión
-- y después de 20261210_seguridad_rls.sql. Es idempotente.
--
-- - El bucket deja de ser público: las URLs antiguas dejan de abrir el fichero.
-- - El panel abre los ficheros con enlaces temporales de /api/archivos/enlace.
-- - Desde el navegador, cada usuario solo puede subir, leer o borrar ficheros de su clínica.
--   Rutas: facturas-pdf/<id_clinica>/..., pacientes/<id_cliente>/... y facturas sueltas
--   (invoice_...) enlazadas desde una factura de su clínica.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.clinicnova_archivo_de_mi_clinica(p_nombre TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN split_part(p_nombre, '/', 1) = 'facturas-pdf' AND split_part(p_nombre, '/', 2) ~ '^[0-9]+$' THEN
      split_part(p_nombre, '/', 2)::BIGINT IN (SELECT public.clinicnova_user_clinic_ids())
    WHEN split_part(p_nombre, '/', 1) = 'pacientes' AND split_part(p_nombre, '/', 2) ~ '^[0-9]+$' THEN
      EXISTS (SELECT 1 FROM clientes c
              WHERE c.id_cliente = split_part(p_nombre, '/', 2)::BIGINT
                AND c.id_clinica IN (SELECT public.clinicnova_user_clinic_ids()))
    ELSE
      EXISTS (SELECT 1 FROM facturas f
              WHERE f.id_clinica IN (SELECT public.clinicnova_user_clinic_ids())
                AND f.pdf_url LIKE '%' || p_nombre)
  END;
$$;
REVOKE ALL ON FUNCTION public.clinicnova_archivo_de_mi_clinica(TEXT) FROM anon;

-- Facturas sueltas para procesar (invoice_<fecha>_<nombre>.pdf): se pueden subir si el usuario
-- pertenece a alguna clínica; leerlas o borrarlas exige una factura de su clínica que las enlace.
CREATE OR REPLACE FUNCTION public.clinicnova_puede_subir_archivo(p_nombre TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.clinicnova_archivo_de_mi_clinica(p_nombre)
      OR (position('/' IN p_nombre) = 0 AND p_nombre LIKE 'invoice\_%'
          AND EXISTS (SELECT 1 FROM public.clinicnova_user_clinic_ids()));
$$;
REVOKE ALL ON FUNCTION public.clinicnova_puede_subir_archivo(TEXT) FROM anon;

-- 1. Bucket privado, máximo 15 MB por fichero
UPDATE storage.buckets
SET public = false,
    file_size_limit = 15728640
WHERE id = 'facturas';

-- 2. Políticas de Storage para el bucket (se sustituyen las que hubiera para él)
DO $$
DECLARE pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND (coalesce(qual, '') ILIKE '%facturas%' OR coalesce(with_check, '') ILIKE '%facturas%')
  LOOP
    EXECUTE format('DROP POLICY %I ON storage.objects', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY cn_facturas_leer ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'facturas' AND public.clinicnova_archivo_de_mi_clinica(name));

CREATE POLICY cn_facturas_subir ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'facturas' AND public.clinicnova_puede_subir_archivo(name));

CREATE POLICY cn_facturas_actualizar ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'facturas' AND public.clinicnova_archivo_de_mi_clinica(name))
  WITH CHECK (bucket_id = 'facturas' AND public.clinicnova_archivo_de_mi_clinica(name));

CREATE POLICY cn_facturas_borrar ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'facturas' AND public.clinicnova_archivo_de_mi_clinica(name));

-- 3. Comprobación: debe salir public = false
SELECT id, public, file_size_limit FROM storage.buckets WHERE id = 'facturas';
