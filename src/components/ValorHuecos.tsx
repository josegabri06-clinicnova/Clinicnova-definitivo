import { useState } from "react";
import { estimarValor, planesSede } from "@/lib/valor-huecos";
import type { Impacto } from "@/lib/impacto-agenda";

type Informe = Impacto & { mes: string; zona: string };
const euros = (n: number) => n.toLocaleString("es-ES", { style: "currency", currency: "EUR" });
const tasa = (n: number | null) => n === null ? "—" : n.toLocaleString("es-ES", { maximumFractionDigits: 1 }) + " %";
const cantidad = (s: string) => /^\d+(?:[.,]\d{1,2})?$/.test(s) ? Number(s.replace(",", ".")) : NaN;

export default function ValorHuecos({ informe }: { informe?: Informe }) {
  const [plan, setPlan] = useState<keyof typeof planesSede>("esencial");
  const [primerMes, setPrimerMes] = useState(true);
  const [extras, setExtras] = useState("0");
  const [costeReal, setCosteReal] = useState("");
  const [ticket, setTicket] = useState(informe ? "" : "100");
  const [variable, setVariable] = useState(informe ? "" : "40");
  const [visitas, setVisitas] = useState(informe ? "0" : "3");
  const tarifa = planesSede[plan];
  const coste = informe ? cantidad(costeReal) : tarifa.cuota + (primerMes ? tarifa.alta : 0) + cantidad(extras);
  const n = cantidad(visitas);
  const resultado = informe && n > informe.recuperados ? null : estimarValor(n, cantidad(ticket), cantidad(variable), coste);
  const campo = "mt-1.5 block rounded-xl border border-slate-300 bg-white w-full min-w-0 px-3 py-2.5 text-base font-semibold text-slate-950 focus:outline-teal-600";
  const datos = informe ? [
    ["Huecos cancelados", String(informe.cancelados)],
    ["Huecos recuperados", String(informe.recuperados)],
    ["Tiempo de sillón recuperado", Math.floor(informe.minutos / 60) + " h " + (informe.minutos % 60) + " min"],
    ["Recuperación", tasa(informe.porcentaje)],
  ] : [];
  const cifras = resultado ? [
    ["Facturación adicional potencial", euros(resultado.facturacion)],
    ["Margen tras el coste mensual", euros(resultado.neto)],
    ["ROI mensual estimado", tasa(resultado.roi)],
  ] : [];
  const umbral = resultado?.umbral;
  const maxVisitas = Math.min(100000, Math.max(20, (umbral ?? 0) * 2, Number.isInteger(n) ? n : 0));
  const equilibrio = umbral ? "Para cubrir el coste necesitas " + umbral + (umbral === 1 ? " visita adicional." : " visitas adicionales.")
    : "Con ese margen por visita no se cubre el coste.";
  function descargar() {
    if (!informe) return;
    const texto = [
      "ClinicNova · Informe de agenda · " + informe.mes + " · " + informe.zona,
      "Toda la sede · Por fecha del hueco · Consulta del " + new Date().toLocaleDateString("es-ES", { timeZone: informe.zona }),
      ...datos.map(f => f.join(" · ")),
      "Solo adelantos aceptados que siguen confirmados o completados en ese horario. Incluye citas futuras.",
      "La agenda no acredita asistencia ni cobro.",
      ...(resultado ? ["", "Escenario introducido por la clínica",
        n + " visitas adicionales · " + euros(cantidad(ticket)) + " por visita · " + euros(cantidad(variable)) + " de coste variable por visita",
        "Coste mensual total · " + euros(coste), ...cifras.map(f => f.join(" · ")), equilibrio,
        "ROI = (visitas adicionales × margen unitario − coste mensual) / coste mensual × 100"] : []),
    ].join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([texto], { type: "text/plain;charset=utf-8" }));
    link.download = "ClinicNova-" + informe.mes + ".txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return <div className="text-sm text-slate-700 text-left">
    {informe && <>
      <dl className="grid gap-2 grid-cols-2 lg:grid-cols-4">
        {datos.map(([label, valor]) => <div key={label} className="rounded-xl bg-teal-50 p-3">
          <dt className="text-teal-900">{label}</dt><dd className="font-semibold text-teal-950 text-xl">{valor}</dd>
        </div>)}
      </dl>
      <p className="text-xs leading-relaxed mt-3 mb-5">Toda la sede · {informe.zona}. Por fecha del hueco, incluidos los futuros. Contamos una vez cada hora de inicio por profesional con cancelación, incluso sin oferta. Solo se recupera si el adelanto aceptado sigue confirmado o completado en ese intervalo. La agenda no acredita asistencia ni cobro.</p>
      <h4 className="font-semibold text-base text-slate-950">Estimar el retorno del mes</h4>
    </>}
    <p className="mb-4 leading-relaxed">{!informe && <strong>Ejemplo editable. </strong>}Cuenta solo las visitas extra que se atenderían al volver a ocupar las horas liberadas. Si solo cambiaste citas de día, indica cero. Estos importes no se guardan.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      {!informe && <>
        <label>Plan de una sede<select className={campo} value={plan} onChange={e => setPlan(e.target.value as keyof typeof planesSede)}>
          {Object.entries(planesSede).map(([v,p]) => <option key={v} value={v}>{p.nombre} · {p.cuota} €/mes</option>)}
        </select></label>
        <label>Periodo<select className={campo} value={primerMes ? "alta" : "mes"} onChange={e => setPrimerMes(e.target.value === "alta")}>
          <option value="alta">Primer mes con alta de {tarifa.alta} €</option><option value="mes">Mes sin alta</option>
        </select></label>
      </>}
      <label>Visitas adicionales {informe && "(0 a " + informe.recuperados + ")"}<input inputMode="numeric" className={campo} value={visitas} onChange={e => setVisitas(e.target.value)}/></label>
      <label>Ingreso medio por visita (€)<input inputMode="decimal" placeholder="Importe" className={campo} value={ticket} onChange={e => setTicket(e.target.value)}/></label>
      <label>Coste variable por visita (€)<input inputMode="decimal" placeholder="Material, laboratorio…" className={campo} value={variable} onChange={e => setVariable(e.target.value)}/></label>
      {informe ? <label>Coste total del mes (€)<input inputMode="decimal" placeholder="Cuota, alta y extras" className={campo} value={costeReal} onChange={e => setCosteReal(e.target.value)}/></label>
        : <label>Otros costes del mes (€)<input inputMode="decimal" className={campo} value={extras} onChange={e => setExtras(e.target.value)}/></label>}
    </div>
    {!informe && <div className="cn-range">
      <label htmlFor="cn-visitas">Simular visitas adicionales <strong>{Number.isInteger(n) && n <= 100000 ? n : "—"}</strong></label>
      <input id="cn-visitas" type="range" min="0" max={maxVisitas} step="1" value={Number.isInteger(n) ? n : 0}
        onChange={event => setVisitas(event.target.value)} />
      <div><span>0</span>{umbral && umbral <= maxVisitas ? <span>Coste cubierto desde {umbral}</span> : null}<span>{maxVisitas}</span></div>
    </div>}
    <div aria-live="polite" className="rounded-2xl bg-slate-950 text-white mt-5 p-5">
      {resultado ? <>
        <p className="text-xs text-slate-300">Coste del mes · {euros(coste)} {!informe && "sin IVA, a tarifa estándar"}</p>
        <p className="text-lg font-semibold my-2 text-teal-200">{equilibrio}</p>
        {!informe && umbral && umbral <= 100000 && n !== umbral && <button type="button" className="text-sm cursor-pointer underline underline-offset-4 mb-3" onClick={() => setVisitas(String(umbral))}>Probar con {umbral} {umbral === 1 ? "visita" : "visitas"}</button>}
        {cifras.map(([label, valor]) => <p key={label} className="flex flex-wrap justify-between gap-1 border-t border-white/15 py-2"><span>{label}</span><b>{valor}</b></p>)}
      </> : <p>{informe && n > informe.recuperados ? "Las visitas adicionales no pueden superar los huecos recuperados en este escenario." : "Introduce visitas enteras e importes válidos. El ingreso por visita y el coste mensual deben ser positivos."}</p>}
    </div>
    <p className="mt-3 text-xs leading-relaxed">El ROI divide el margen después de costes entre el coste mensual. El resultado depende de tus supuestos. {informe ? "Incluye en el coste la cuota, el alta si procede y cualquier gasto extra." : "Añade los mensajes fuera de tarifa y otros gastos si procede. La simulación omite promociones."}</p>
    {informe && <button type="button" className="mt-4 font-semibold text-teal-800 underline" onClick={descargar}>Descargar resumen {resultado ? "con estimación" : "de agenda"} sin datos personales</button>}
  </div>;
}
