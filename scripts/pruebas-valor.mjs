import test from "node:test";
import assert from "node:assert/strict";
import { medirAgenda } from "../src/lib/impacto-agenda.ts";
import { estimarValor, annualCost, planesSede } from "../src/lib/valor-huecos.ts";
const hueco = {id_cita:1, id_trabajador:8, estado:"Cancelada", fecha:"2027-03-01T00:15:00", fecha_fin:"2027-03-01T01:15:00"};
const cita = {...hueco, id_cita:2, estado:"Confirmada", fecha_fin:"2027-03-01T01:00:00"};
const oferta = {origen:1, destino:2, id_trabajador:8, estado:"aceptada", inicio:hueco.fecha+"Z", fin:hueco.fecha_fin+"Z",
  anterior:"2027-03-03T11:00:00Z", anterior_fin:"2027-03-03T11:45:00Z"};
const medir = (citas, ofertas=[oferta]) => medirAgenda(citas,ofertas,"2027-03","Europe/Madrid");
test("cuenta huecos físicos una sola vez, incluye los que no tuvieron oferta, mide solo los minutos ocupados",()=>{
  assert.deepEqual(medir([hueco,cita,{...hueco,id_cita:3},{...hueco,id_cita:4,id_trabajador:9}],[oferta,oferta]),
    {cancelados:2,recuperados:1,minutos:45,porcentaje:50});
});
test("sin cancelaciones no da un porcentaje ficticio",()=>assert.equal(medir([cita]).porcentaje,null));
test("corte de mes local con desfase y cita completada",()=>{
  const inicio="2027-02-28T23:15:00Z", fin="2027-03-01T00:15:00Z";
  const h={...hueco,fecha:inicio,fecha_fin:fin};
  const c={...cita,estado:"Completada",fecha:inicio,fecha_fin:"2027-03-01T00:00:00Z"};
  const o={...oferta,inicio,fin};
  assert.equal(medir([h,c],[o]).recuperados,1);
  assert.equal(medirAgenda([h,c],[o],"2027-02","Europe/Madrid").cancelados,0);
});
for (const cambios of [{estado:"Cancelada"},{estado:"No Show"},{id_trabajador:99},{fecha_fin:null},{fecha:"2027-03-02T00:15:00"}]) {
  test("descarta destino modificado "+JSON.stringify(cambios),()=>assert.equal(medir([hueco,{...cita,...cambios}]).minutos,0));
}
test("no atribuye propuestas ni horas modificadas",()=>{
  assert.equal(medir([hueco,cita],[{...oferta,estado:"enviada"},{...oferta,inicio:"2027-03-01T03:00:00Z"}]).recuperados,0);
});
test("sin visitas incrementales no hay facturación, alta incluida",()=>{
  assert.deepEqual(estimarValor(0,100,40,480),{facturacion:0,neto:-480,roi:-100,umbral:8});
  assert.equal(estimarValor(8,100,40,480).roi,0);
});
test("no redondea hacia abajo el umbral y conserva céntimos",()=>{
  assert.equal(estimarValor(3,100,40,190).umbral,4);
  assert.equal(estimarValor(3,0.3,0.2,0.3).neto,0);
  assert.equal(estimarValor(3,70,80,190).umbral,null);
});
test("rechaza datos no válidos",()=>{
  for (const n of [NaN,Infinity,-1,0.5]) assert.equal(estimarValor(n,50,5,190),null);
  assert.equal(estimarValor(2,90,20,0),null);
});
test("comparativa dental suma una sola alta y redondea las visitas al final",()=>{
  const {esencial,clinica}=planesSede;
  assert.deepEqual(annualCost(esencial.cuota,esencial.alta,"50,00"),{total:2570,visits:52});
  assert.deepEqual(annualCost(clinica.cuota,clinica.alta,"50"),{total:3970,visits:80});
  assert.equal(annualCost(190,290,"25.70").visits,100);
  for(const value of ["","0","-1","1e3","1,002","a"])assert.equal(annualCost(190,290,value).visits,null);
});
