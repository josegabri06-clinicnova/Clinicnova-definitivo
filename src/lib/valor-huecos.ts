export const planesSede = {
  esencial: { nombre: "Esencial", cuota: 190, alta: 290 },
  clinica: { nombre: "Clínica", cuota: 290, alta: 490 },
};

export function estimarValor(visitas: number, ticket: number, variable: number, coste: number) {
  if (!Number.isInteger(visitas) || visitas < 0 || visitas > 100000 ||
      ![ticket, variable, coste].every(n => Number.isFinite(n) && n >= 0 && n <= 1000000) ||
      ticket <= 0 || coste <= 0) return null;
  const precio = Math.round(ticket * 100);
  const margen = precio - Math.round(variable * 100);
  const inversion = Math.round(coste * 100);
  if (!precio || !inversion) return null;
  const neto = visitas * margen - inversion;
  return {
    facturacion: visitas * precio / 100, neto: neto / 100, roi: 100 * neto / inversion,
    umbral: margen > 0 ? Math.ceil(inversion / margen) : null,
  };
}
