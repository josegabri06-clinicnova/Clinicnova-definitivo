-- ClinicNova · Comprobación de solo lectura para el SQL Editor de Supabase.
-- No consulta las filas de la bandeja ni modifica el esquema.
with tabla as (
  select to_regclass('public.leads_web') as id
), faltan as (
  select campo
  from tabla, unnest(array[
    'id','nombre','email','telefono','origen','version_privacidad','creado_at',
    'fase','proxima_at','revision','actualizado_por','actualizado_at'
  ]) as requerido(campo)
  where not exists (
    select 1 from pg_attribute
    where attrelid = tabla.id and attname = requerido.campo and not attisdropped
  )
), estado as (
  select tabla.id, c.relrowsecurity,
    case when exists (select 1 from pg_attribute where attrelid = tabla.id
          and attname = 'id' and not attisdropped)
      then pg_get_serial_sequence('public.leads_web','id') end as secuencia
  from tabla left join pg_class c on c.oid = tabla.id
)
select case
  when id is null then 'INSTALAR BANDEJA'
  when exists (select 1 from faltan where campo in ('id','nombre','email','telefono','origen','version_privacidad','creado_at'))
    then 'REVISAR ESTRUCTURA'
  when exists (select 1 from faltan) then 'INSTALAR BANDEJA'
  when not relrowsecurity
    or has_table_privilege('anon', id, 'SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('authenticated', id, 'SELECT,INSERT,UPDATE,DELETE')
    or not has_table_privilege('service_role', id, 'SELECT')
    or not has_table_privilege('service_role', id, 'INSERT')
    or not has_table_privilege('service_role', id, 'UPDATE')
    or (secuencia is not null and not has_sequence_privilege('service_role', secuencia, 'USAGE'))
    then 'REVISAR PERMISOS'
  else 'LISTO'
end as resultado,
coalesce((select string_agg(campo, ', ' order by campo) from faltan), 'Ninguna') as columnas_ausentes
from estado;
