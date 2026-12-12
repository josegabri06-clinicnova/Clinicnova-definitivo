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
create table trabajadores_v2 (id_clinica bigint,id_trabajador bigint,activo boolean);
insert into trabajadores_v2 values (1,1,true);
create table citas_generadas_v2 (
 id_cita bigint primary key, id_clinica bigint default 1, id_trabajador bigint default 1,
 telefono text, nombre_cliente text default 'Ejemplo', fecha timestamptz, fecha_fin timestamptz,
 estado text default 'Confirmada', id_googlecalendar text, id_gabinete int,
 recordatorio_enviado boolean default true, notas text default 'Nota [24h_sent]', updated_at timestamptz
);
grant select,insert,update on citas_generadas_v2,trabajadores_v2 to service_role;
\i supabase/migrations/20261212115712_recuperacion_huecos.sql
\i supabase/migrations/20261212115712_recuperacion_huecos.sql
set role service_role;
insert into citas_generadas_v2(id_cita,telefono,fecha,fecha_fin,estado)
values(1,'600000001',current_date+interval '2 days 9 hours',current_date+interval '2 days 10 hours','Cancelada');
insert into citas_generadas_v2(id_cita,telefono,fecha,fecha_fin)
select n, '60000000'||n, fecha+n*interval '1 day', fecha+n*interval '1 day'+interval '45 min'
from citas_generadas_v2 cross join generate_series(2,9) n where id_cita=1;
update citas_generadas_v2 set telefono='+34 600 000 002' where id_cita=5;
update citas_generadas_v2 set id_trabajador=2 where id_cita=6;
update citas_generadas_v2 set fecha_fin=fecha+interval '61 min' where id_cita=7;
update citas_generadas_v2 set id_clinica=2 where id_cita=8;
insert into pacientes_comunicaciones(telefono,id_clinica,baja_comercial_at) values('34600000009',1,now());
do $$
declare tok uuid;
begin
 assert not has_table_privilege('authenticated','public.ofertas_adelanto','SELECT');
 assert not has_function_privilege('anon','public.preparar_adelantos(bigint,bigint)','execute');
 assert (select count(*)=3 from public.preparar_adelantos(1,1));
 assert (select array_agg(destino order by destino)=array[2,3,4]::bigint[] from ofertas_adelanto);
 assert not exists(select from public.preparar_adelantos(1,1));
 update ofertas_adelanto set estado='enviada';
 select id into tok from ofertas_adelanto where destino=4;
 assert responder_adelanto(1,tok,'600000002',true,null,false)='invalida';
 assert responder_adelanto(2,tok,'600000004',true,null,false)='invalida';
 assert responder_adelanto(1,tok,'600000004',false,null,false)='rechazada';
 assert responder_adelanto(1,tok,'600000004',true,null,false)='cerrada';
end $$;
SQL
prueba() {
  psql -X -Atq -v ON_ERROR_STOP=1 -h "$tmp" -d postgres -c "set role service_role; begin;
    select responder_adelanto(1,id,'60000000$1',true,null,false) from ofertas_adelanto where destino=$1;
    select pg_sleep(0.25); commit;" > "$tmp/$1"
}
prueba 2 & a=$!
prueba 3 & b=$!
wait "$a"
wait "$b"
grep -x aceptada "$tmp/2" "$tmp/3"
grep -x cerrada "$tmp/2" "$tmp/3"
psql -X -v ON_ERROR_STOP=1 -h "$tmp" -d postgres <<'SQL'
set role service_role;
do $$
declare o ofertas_adelanto%rowtype;
begin
 select * into strict o from ofertas_adelanto where estado='aceptada';
 assert responder_adelanto(1,o.id,'60000000'||o.destino,true,null,false)='procesada';
 assert (select fecha=o.inicio and fecha_fin=fecha+interval '45 min' and not recordatorio_enviado and notas='Nota '
    from citas_generadas_v2 where id_cita=o.destino);
 assert (select count(*)=1 from citas_generadas_v2 where fecha=o.inicio and estado='Confirmada');
 begin
   insert into citas_generadas_v2(id_cita,fecha,fecha_fin) values (10,o.inicio+interval '30 min',o.fin);
   raise exception 'Se permitió solapar otra reserva';
 exception when exclusion_violation then null; end;
 insert into citas_generadas_v2(id_cita,fecha,fecha_fin) values (10,o.inicio+interval '45 min',o.fin);
 insert into citas_generadas_v2(id_cita,fecha,fecha_fin,estado)
 values (11,o.inicio+interval '1 day',o.fin+interval '1 day','Cancelada');
 perform preparar_adelantos(1,11);
 update ofertas_adelanto set estado='enviada' where origen=11;
 insert into citas_generadas_v2(id_cita,fecha,fecha_fin) values (12,o.inicio+interval '1 day',o.fin+interval '1 day');
 select * into strict o from ofertas_adelanto where destino=4 and origen=11;
 assert responder_adelanto(1,o.id,'600000004',true,null,false)='ocupada';
 assert (select fecha=o.anterior from citas_generadas_v2 where id_cita=4);
 update citas_generadas_v2 set estado='Cancelada' where id_cita=12;
 update citas_generadas_v2 set fecha=fecha+interval '5 min' where id_cita in (2,3) and fecha>o.inicio;
 select * into strict o from ofertas_adelanto where destino in (2,3) and origen=11;
 assert responder_adelanto(1,o.id,'60000000'||o.destino,true,null,false)='cerrada';
end $$;
SQL
psql -X -v ON_ERROR_STOP=1 -h "$tmp" -d postgres <<'SQL'
set role service_role;
insert into trabajadores_v2 values(3,3,true);
insert into citas_generadas_v2(id_cita,id_clinica,id_trabajador,telefono,fecha,fecha_fin,estado)
select 20+n,3,3,'61111111'||n,current_date+(n+1)*interval '1 day'+interval '8 hours',
       current_date+(n+1)*interval '1 day'+interval '9 hours',case when n=0 then 'Cancelada' else 'Confirmada' end
from generate_series(0,5) n;
do $$
declare tok uuid;
begin
 assert (select count(*)=3 from public.preparar_adelantos(3,20));
 update ofertas_adelanto set estado='enviada' where origen=20;
 update ofertas_adelanto set vence=now()-interval '1 minute' where destino=21 returning id into strict tok;
 assert responder_adelanto(3,tok,'611111111',true,null,false)='cerrada';
 insert into pacientes_comunicaciones(telefono,id_clinica,baja_comercial_at) values ('34611111112',3,now());
 select id into strict tok from ofertas_adelanto where destino=22;
 assert responder_adelanto(3,tok,'611111112',true,null,false)='cerrada';
 update citas_generadas_v2 set estado='Confirmada' where id_cita=20;
 select id into strict tok from ofertas_adelanto where destino=23;
 assert responder_adelanto(3,tok,'611111113',true,null,false)='cerrada';
 assert not exists(select from ofertas_adelanto where origen=20 and estado='aceptada');
end $$;
SQL
# Tablas antiguas con horas de pared. PostgreSQL materializa esas horas en UTC
# en ofertas_adelanto y vuelve a escribir la hora local al adjudicar la cita.
psql -X -v ON_ERROR_STOP=1 -h "$tmp" -d postgres <<'SQL'
create database agenda_local;
\connect agenda_local
set time zone 'UTC';
create table trabajadores_v2 (id_clinica bigint,id_trabajador bigint,activo boolean);
insert into trabajadores_v2 values (1,1,true);
create table citas_generadas_v2 (
 id_cita bigint primary key, id_clinica bigint default 1, id_trabajador bigint default 1,
 telefono text, nombre_cliente text default 'Ejemplo', fecha timestamp without time zone, fecha_fin timestamp without time zone,
 estado text default 'Confirmada', id_googlecalendar text, id_gabinete int,
 recordatorio_enviado boolean default true, notas text default 'Nota [24h_sent]', updated_at timestamp without time zone
);
grant select,insert,update on citas_generadas_v2,trabajadores_v2 to service_role;
\i supabase/migrations/20261212115712_recuperacion_huecos.sql
\i supabase/migrations/20261212115712_recuperacion_huecos.sql
insert into trabajadores_v2 values (9,9,true);
set role service_role;
insert into citas_generadas_v2(id_cita,id_clinica,id_trabajador,telefono,fecha,fecha_fin,estado) values
 (41,9,9,'600000011','2099-12-14T09:00:00+01:00','2099-12-14T10:00:00+01:00','Cancelada'),
 (42,9,9,'600000012','2099-12-16T10:00:00+01:00','2099-12-16T11:00:00+01:00','Confirmada');
do $$
declare o record;
begin
 select * into strict o from public.preparar_adelantos(9,41);
 assert o.anterior='2099-12-16T10:00:00Z'::timestamptz;
 assert o.anterior<>'2099-12-16T10:00:00+01:00'::timestamptz;
 update ofertas_adelanto set estado='enviada' where id=o.oferta;
 assert responder_adelanto(9,o.oferta,'600000012',true,null,false)='aceptada';
 assert (select fecha=timestamp '2099-12-14 09:00' and fecha_fin=timestamp '2099-12-14 10:00'
   from citas_generadas_v2 where id_cita=42);
end $$;
SQL
