#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d /private/tmp/cn-check.XXXXXXXX)
echo "Base temporal en $tmp"
initdb -D "$tmp/pg" --no-locale -E UTF8 --auth-local=trust --auth-host=reject >/dev/null
pg_ctl -D "$tmp/pg" -o "-h '' -k $tmp -c unix_socket_permissions=0700" -l "$tmp/registro" -w start
trap 'pg_ctl -D "$tmp/pg" -m fast -w stop' EXIT
psql -X -v ON_ERROR_STOP=1 -h "$tmp" -d postgres <<'SQL'
create role anon;
create role authenticated;
create role service_role bypassrls;
-- Instalación sin la migración anterior en otra base local desechable.
create database bandeja_limpia;
\connect bandeja_limpia
\i scripts/sql/comprobar-bandeja-dental.sql
\i supabase/migrations/20261212_solicitudes_demo.sql
\i scripts/sql/comprobar-bandeja-dental.sql
\i scripts/sql/medir-comparativa-dental.sql
set role service_role;
insert into public.leads_web (nombre,email,telefono) values ('Nueva','test@example.invalid','000000000');
do $$
begin
  assert (select fase='pendiente' and revision=0 and proxima_at is null from public.leads_web where id=1);
end $$;
insert into public.leads_web(nombre,email,telefono,origen)
values ('Prueba','test@example.invalid','000000000','comparativa/google/huecos');
\i scripts/sql/medir-comparativa-dental.sql
\connect postgres
\i supabase/migrations/20261210_privacidad_pacientes.sql
insert into leads_web(nombre,email,telefono) values ('Antigua','a@example.invalid','000000000');
\i supabase/migrations/20261212_solicitudes_demo.sql
\i supabase/migrations/20261212_solicitudes_demo.sql
\i scripts/sql/comprobar-bandeja-dental.sql
\i scripts/sql/medir-comparativa-dental.sql
set role service_role;
insert into leads_web(nombre,email,telefono,origen,version_privacidad)
values ('Ejemplo','ejemplo@example.invalid','000000000','dental/socio/taller','prueba');
do $$
begin
  assert (select count(*)=2 from leads_web where fase='pendiente' and revision=0);
  assert not has_table_privilege('authenticated','public.leads_web','SELECT');
  assert not has_table_privilege('anon','public.leads_web','SELECT');
  begin
    update leads_web set fase='reservada' where id=2;
    raise exception 'Se guardó una reserva sin hora';
  exception when check_violation then null; end;
  update leads_web set fase='reservada', proxima_at=now()+interval '1 day',revision=1
    where id=2 and revision=0;
  assert found;
  update leads_web set fase='cerrada', proxima_at=null where id=2 and revision=0;
  assert not found;
  update leads_web set fase='excluida', proxima_at=null, revision=2 where id=2 and revision=1;
  assert found;
  update leads_web set fase='pendiente' where id=2 and revision=2 and fase<>'excluida';
  assert not found;
  assert (select count(*)=1 from leads_web where fase='pendiente');
end $$;
reset role;
\i supabase/migrations/20261212_solicitudes_demo.sql
do $$
begin
  assert (select fase='excluida' and revision=2 from public.leads_web where id=2);
end $$;
\i scripts/sql/resultado-comercial.sql
\i scripts/sql/resultado-comercial.sql
set role service_role;
do $$
begin
  assert (select fase='excluida' from public.leads_web where id=2);
  update public.leads_web set fase='ganada' where id=1;
  update public.leads_web set fase='perdida' where id=1;
  begin
    update public.leads_web set fase='ganada', proxima_at=now() where id=1;
    raise exception 'Se guardó una venta cerrada con seguimiento';
  exception when check_violation then null; end;
end $$;
reset role;
select id,nombre,fase,revision from leads_web order by id;
SQL
