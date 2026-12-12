-- Ejecutar una vez en el proyecto de ClinicNova. No genera ofertas históricas.
begin;
set local lock_timeout = '5s';

create table if not exists public.pacientes_comunicaciones (
  telefono text not null, id_clinica bigint not null, aviso_privacidad_at timestamptz,
  baja_comercial_at timestamptz, actualizado_at timestamptz not null default now(),
  primary key (telefono,id_clinica)
);
alter table public.pacientes_comunicaciones enable row level security;
revoke all on public.pacientes_comunicaciones from public, anon, authenticated;
grant select,insert,update on public.pacientes_comunicaciones to service_role;

create table if not exists public.ofertas_adelanto (
  id uuid primary key default gen_random_uuid(),
  id_clinica bigint not null, id_trabajador bigint not null,
  origen bigint not null, destino bigint not null,
  inicio timestamptz not null, fin timestamptz not null,
  anterior timestamptz not null, anterior_fin timestamptz not null,
  huella bytea not null, gabinete text, cliente text,
  creada timestamptz not null default now(), vence timestamptz not null,
  estado text not null default 'preparada' check (estado in
    ('preparada','enviada','fallida','rechazada','caducada','aceptada')),
  calendario text check (calendario in ('pendiente','ok','revisar','sin_google')),
  aviso text check (aviso in ('pendiente','ok','revisar')),
  mensaje_id text, confirmacion_id text,
  check (origen <> destino and inicio < fin and fin <= anterior and anterior < anterior_fin
    and anterior_fin - anterior <= fin - inicio and vence <= inicio),
  unique (id_clinica,origen,inicio,huella)
);
create unique index if not exists adelanto_un_ganador on public.ofertas_adelanto
  (id_clinica,origen,inicio) where estado='aceptada';
create index if not exists adelanto_agenda on public.ofertas_adelanto (id_clinica,creada desc);
create index if not exists adelanto_cita on public.ofertas_adelanto (id_clinica,destino,inicio) where estado='aceptada';
alter table public.ofertas_adelanto enable row level security;
revoke all on public.ofertas_adelanto from public,anon,authenticated;
grant select,insert,update on public.ofertas_adelanto to service_role;

create or replace function public.telefono_adelanto(t text) returns text
language sql immutable strict set search_path='' as $$
  select case when length(d)=9 then '34'||d else d end
  from (select regexp_replace(regexp_replace(t,'[^0-9]','','g'),'^00','') d) s
$$;

-- El bloqueo se comparte con las reservas del panel, portal e importaciones.
-- Solo se rechaza una colisión si interviene un adelanto adjudicado en ese intervalo.
create or replace function public.proteger_adelanto() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.fecha is null or new.id_clinica is null or lower(new.estado) in ('cancelada','cancelled')
     or new.fecha < now() - interval '1 day' then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('adelanto:'||new.id_clinica,0));
  if exists (
    select 1 from public.ofertas_adelanto o
    join public.citas_generadas_v2 c on c.id_clinica=o.id_clinica
      and ((o.destino=new.id_cita and o.inicio=new.fecha) or (o.destino=c.id_cita and o.inicio=c.fecha))
    where o.id_clinica=new.id_clinica and o.estado='aceptada'
      and o.inicio < coalesce(new.fecha_fin,new.fecha+interval '1 hour') and o.fin > new.fecha
      and c.id_cita <> new.id_cita and coalesce(lower(c.estado),'') not in ('cancelada','cancelled')
      and c.fecha < coalesce(new.fecha_fin,new.fecha+interval '1 hour')
      and coalesce(c.fecha_fin,c.fecha+interval '1 hour') > new.fecha
      and (c.id_trabajador=new.id_trabajador or public.telefono_adelanto(c.telefono::text)=public.telefono_adelanto(new.telefono::text)
        or to_jsonb(c)->>'id_gabinete'=to_jsonb(new)->>'id_gabinete')
  ) then raise exception 'La reserva coincide con un adelanto' using errcode='23P01'; end if;
  return new;
end $$;
revoke all on function public.proteger_adelanto() from public,anon,authenticated;
drop trigger if exists proteger_adelanto on public.citas_generadas_v2;
create trigger proteger_adelanto before insert or update of fecha,fecha_fin,id_clinica,id_trabajador,estado,telefono
  on public.citas_generadas_v2 for each row execute function public.proteger_adelanto();

create or replace function public.preparar_adelantos(p_clinica bigint,p_origen bigint)
returns table (oferta uuid, telefono text, paciente text, inicio timestamptz, anterior timestamptz,
               anterior_fin timestamptz, profesional bigint, evento text)
language plpgsql set search_path='' as $$
declare h public.citas_generadas_v2%rowtype;
begin
  select * into h from public.citas_generadas_v2 c where c.id_cita=p_origen and c.id_clinica=p_clinica
    and lower(c.estado) in ('cancelada','cancelled') and c.id_trabajador>0 and c.fecha>clock_timestamp()
    and c.fecha_fin>c.fecha and c.fecha_fin<=c.fecha+interval '24 hours'
    and date_trunc('minute',c.fecha)=c.fecha and date_trunc('minute',c.fecha_fin)=c.fecha_fin
    for update;
  if not found then return; end if;
  if exists(select from public.ofertas_adelanto o where o.id_clinica=p_clinica and o.origen=p_origen and o.inicio=h.fecha)
    or not exists(select from public.trabajadores_v2 w where w.id_clinica=p_clinica and w.id_trabajador=h.id_trabajador
      and coalesce(to_jsonb(w)->>'activo','true')<>'false') then return; end if;

  return query
  with elegibles as (
    select distinct on (public.telefono_adelanto(c.telefono::text))
      c.id_cita, c.fecha, c.fecha_fin, c.nombre_cliente, public.telefono_adelanto(c.telefono::text) tel, c.id_googlecalendar, to_jsonb(c)->>'id_cliente' cliente
    from public.citas_generadas_v2 c
    where c.id_clinica=p_clinica and c.id_trabajador=h.id_trabajador
      and (to_jsonb(c)->>'id_gabinete') is not distinct from (to_jsonb(h)->>'id_gabinete')
      and lower(c.estado) in ('confirmada','pendiente') and c.fecha>=h.fecha_fin and c.fecha<=h.fecha+interval '14 days'
      and c.fecha_fin>c.fecha and c.fecha_fin-c.fecha<=h.fecha_fin-h.fecha
      and mod(extract(epoch from c.fecha_fin-c.fecha)::numeric,60)=0
      and public.telefono_adelanto(c.telefono::text) ~ '^[1-9][0-9]{8,14}$'
      and public.telefono_adelanto(c.telefono::text) is distinct from public.telefono_adelanto(h.telefono::text)
      and not exists(select from public.pacientes_comunicaciones b where b.id_clinica=p_clinica
        and b.telefono=public.telefono_adelanto(c.telefono::text) and b.baja_comercial_at is not null)
      and not exists(select from public.citas_generadas_v2 x where x.id_clinica=p_clinica
        and coalesce(lower(x.estado),'') not in ('cancelada','cancelled')
        and x.fecha<h.fecha+(c.fecha_fin-c.fecha) and coalesce(x.fecha_fin,x.fecha+interval '1 hour')>h.fecha
        and (x.id_trabajador=h.id_trabajador or to_jsonb(x)->>'id_gabinete'=to_jsonb(h)->>'id_gabinete'
          or public.telefono_adelanto(x.telefono::text)=public.telefono_adelanto(c.telefono::text)))
    order by public.telefono_adelanto(c.telefono::text), c.fecha, c.id_cita
  ), nuevas as (
    insert into public.ofertas_adelanto as o
      (id_clinica,id_trabajador,origen,destino,inicio,fin,anterior,anterior_fin,huella,gabinete,cliente,vence)
    select p_clinica,h.id_trabajador,p_origen,e.id_cita,h.fecha,h.fecha_fin,e.fecha,e.fecha_fin,
      sha256(convert_to(e.tel,'UTF8')),to_jsonb(h)->>'id_gabinete',e.cliente,least(h.fecha,now()+interval '24 hours')
    from elegibles e order by e.fecha,e.id_cita limit 3
    returning o.*
  )
  select n.id,e.tel,e.nombre_cliente::text,n.inicio,n.anterior,n.anterior_fin,n.id_trabajador,e.id_googlecalendar::text
    from nuevas n join elegibles e on n.destino=e.id_cita;
end $$;

create or replace function public.responder_adelanto(p_clinica bigint,p_oferta uuid,p_telefono text,
  p_aceptar boolean,p_evento text,p_recordatorio boolean)
returns text language plpgsql set search_path='' as $$
declare
  o public.ofertas_adelanto%rowtype;
  h public.citas_generadas_v2%rowtype;
  c public.citas_generadas_v2%rowtype;
begin
  select * into o from public.ofertas_adelanto where id=p_oferta and id_clinica=p_clinica
    and huella=sha256(convert_to(public.telefono_adelanto(p_telefono),'UTF8'));
  if not found then return 'invalida'; end if;
  -- Bloquear siempre la cancelación antes de cualquier oferta de la misma ronda.
  select * into h from public.citas_generadas_v2 where id_clinica=p_clinica and id_cita=o.origen for update;
  select * into c from public.citas_generadas_v2 where id_clinica=p_clinica and id_cita=o.destino for update;
  perform pg_advisory_xact_lock(hashtextextended('adelanto:'||p_clinica,0));
  select * into o from public.ofertas_adelanto where id=p_oferta for update;
  if o.estado='aceptada' then return 'procesada'; end if;
  if o.estado<>'enviada' then return 'cerrada'; end if;
  if not p_aceptar then
    update public.ofertas_adelanto set estado='rechazada' where id=p_oferta;
    return 'rechazada';
  end if;
  if (p_aceptar and o.vence>clock_timestamp() and lower(h.estado) in ('cancelada','cancelled')
    and h.fecha=o.inicio and h.fecha_fin=o.fin and h.id_trabajador=o.id_trabajador
    and c.fecha=o.anterior and c.fecha_fin=o.anterior_fin and c.id_trabajador=o.id_trabajador
    and (to_jsonb(h)->>'id_gabinete') is not distinct from o.gabinete
    and (to_jsonb(c)->>'id_gabinete') is not distinct from o.gabinete
    and (to_jsonb(c)->>'id_cliente') is not distinct from o.cliente
    and c.id_googlecalendar::text is not distinct from p_evento
    and lower(c.estado) in ('confirmada','pendiente')
    and public.telefono_adelanto(c.telefono::text)=public.telefono_adelanto(p_telefono)
    and public.telefono_adelanto(h.telefono::text) is distinct from public.telefono_adelanto(p_telefono)
    and exists(select from public.trabajadores_v2 w where w.id_clinica=p_clinica and w.id_trabajador=o.id_trabajador
      and coalesce(to_jsonb(w)->>'activo','true')<>'false')
    and not exists(select from public.pacientes_comunicaciones b where b.id_clinica=p_clinica
      and b.telefono=public.telefono_adelanto(p_telefono) and b.baja_comercial_at is not null)
  ) is not true then
    update public.ofertas_adelanto set estado='caducada' where id=p_oferta;
    return 'cerrada';
  end if;

  begin
    update public.ofertas_adelanto set estado='aceptada',calendario='pendiente',aviso='pendiente' where id=p_oferta;
    -- El trigger comprueba solapes bajo el mismo bloqueo incluso para escrituras externas.
    update public.citas_generadas_v2 set fecha=o.inicio,fecha_fin=o.inicio+(o.anterior_fin-o.anterior),
      estado='Confirmada',recordatorio_enviado=coalesce(p_recordatorio,false),updated_at=now(),
      notas=replace(replace(notas,'[24h_sent]',''),'[48h_sent]','')
      where id_clinica=p_clinica and id_cita=o.destino;
    if not found then raise exception 'No se pudo mover la cita'; end if;
  exception when exclusion_violation then
    update public.ofertas_adelanto set estado='caducada' where id=p_oferta;
    return 'ocupada';
  end;
  update public.ofertas_adelanto set estado='caducada' where id_clinica=p_clinica
    and ((origen=o.origen and inicio=o.inicio) or destino=o.destino)
    and estado in ('preparada','enviada');
  return 'aceptada';
end $$;

revoke all on function public.telefono_adelanto(text),public.preparar_adelantos(bigint,bigint),
  public.responder_adelanto(bigint,uuid,text,boolean,text,boolean) from public,anon,authenticated;
grant execute on function public.telefono_adelanto(text),public.preparar_adelantos(bigint,bigint),
  public.responder_adelanto(bigint,uuid,text,boolean,text,boolean) to service_role;
-- Comprueba el contrato de la agenda sin leer datos de pacientes ni enviar mensajes.
do $$
begin
  perform id_cita,id_clinica,id_trabajador,telefono,nombre_cliente,fecha,fecha_fin,estado,
    id_googlecalendar,recordatorio_enviado,notas,updated_at from public.citas_generadas_v2 where false;
  perform id_clinica,id_trabajador from public.trabajadores_v2 where false;
  perform * from public.preparar_adelantos(null,null);
  perform public.responder_adelanto(null,null,null,false,null,false);
end $$;
notify pgrst,'reload schema';
commit;
