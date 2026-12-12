-- Requiere 20261210_privacidad_pacientes.sql. Una solicitud = una tarea.
-- Los registros previos quedan pendientes de revisión, sin generar comunicaciones.
begin;
alter table public.leads_web
  add column if not exists fase text not null default 'pendiente',
  add column if not exists proxima_at timestamptz,
  add column if not exists revision integer not null default 0,
  add column if not exists actualizado_por uuid,
  add column if not exists actualizado_at timestamptz;
alter table public.leads_web drop constraint if exists leads_web_fase_fecha;
alter table public.leads_web add constraint leads_web_fase_fecha check (
  (fase in ('pendiente','cerrada','excluida') and proxima_at is null)
  or (fase in ('seguimiento','reservada','realizada') and proxima_at is not null)
);
create index if not exists leads_web_tareas on public.leads_web(proxima_at, creado_at, id);
alter table public.leads_web enable row level security;
revoke all on public.leads_web from public, anon, authenticated;
grant select,insert,update on public.leads_web to service_role;
grant usage on sequence public.leads_web_id_seq to service_role;
commit;
