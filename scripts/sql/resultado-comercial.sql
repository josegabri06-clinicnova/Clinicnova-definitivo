-- Ejecutar solo en el SQL Editor del proyecto ClinicNova. No reclasifica ventas anteriores.
begin;
set local lock_timeout = '4s';
alter table public.leads_web drop constraint if exists leads_web_fase_fecha;
alter table public.leads_web add constraint leads_web_fase_fecha check (
  (fase in ('pendiente','cerrada','excluida','ganada','perdida') and proxima_at is null)
  or (fase in ('seguimiento','reservada','realizada') and proxima_at is not null)
);
commit;
