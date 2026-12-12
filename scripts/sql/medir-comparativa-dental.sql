-- ClinicNova · Solo lectura. Solicitudes de los últimos 28 días naturales, incluido hoy.
-- Fases actuales de las solicitudes, no un historial ni un recuento de clientes de pago.
-- La fuente Google procede de una etiqueta o del referente y no certifica el tráfico orgánico.
with periodo as (
  select (now() at time zone 'Europe/Madrid')::date as hoy
), solicitudes as (
  select case split_part(origen, '/', 2)
    when 'google' then 'Google'
    when 'google_ads' then 'Google Ads'
    when 'linkedin' then 'LinkedIn'
    when 'socio' then 'Socio'
    when 'qr' then 'QR'
    when 'referido' then 'Referido'
    else 'Sin identificar'
  end as fuente, fase
  from public.leads_web, periodo
  where origen like 'comparativa/%'
    and creado_at >= ((hoy - 27)::timestamp at time zone 'Europe/Madrid')
    and creado_at < ((hoy + 1)::timestamp at time zone 'Europe/Madrid')
)
select coalesce(fuente, 'TOTAL') as fuente,
  count(*) as solicitudes,
  count(*) filter (where fase = 'pendiente') as pendientes,
  count(*) filter (where fase = 'seguimiento') as seguimiento,
  count(*) filter (where fase = 'reservada') as demo_reservada,
  count(*) filter (where fase = 'realizada') as demo_realizada,
  count(*) filter (where fase = 'ganada') as ganadas,
  count(*) filter (where fase = 'perdida') as perdidas,
  count(*) filter (where fase = 'cerrada') as cerradas,
  count(*) filter (where fase = 'excluida') as no_contactar
from solicitudes
group by rollup(fuente)
order by grouping(fuente) desc, solicitudes desc;
