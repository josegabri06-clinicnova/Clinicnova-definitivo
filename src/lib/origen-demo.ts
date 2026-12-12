// Catálogo cerrado. Nunca almacenar cadenas libres de la URL, correos o nombres.
export function origenDemo(page: unknown, source: unknown, campaign: unknown) {
  const area = page === '/clinicas-dentales' ? 'dental' : page === '/demo' ? 'demo' : 'home';
  const medium = typeof source === 'string' && ['socio','linkedin','google','qr','referido'].includes(source)
    ? source : 'sin_fuente';
  const test = typeof campaign === 'string' && ['agenda','presupuesto','taller','huecos'].includes(campaign)
    ? campaign : 'general';
  return [area, medium, test].join('/');
}
