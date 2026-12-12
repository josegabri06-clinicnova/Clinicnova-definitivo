import { useEffect, useState } from "react";
import { DateTime } from "luxon";
import ValorHuecos from "@/components/ValorHuecos";
import type { Impacto } from "@/lib/impacto-agenda";
import { apiFetch } from "@/utils/api-client";

export default function Rentabilidad({ zona }: { zona: string }) {
  const [abierto, abrir] = useState(false);
  const [mes, cambiar] = useState(() => DateTime.now().setZone(zona).toFormat("yyyy-MM"));
  const [revision, refrescar] = useState(0);
  const [datos, mostrar] = useState<(Impacto & { mes: string; zona: string }) | null>(null);
  const [error, avisar] = useState("");
  useEffect(() => {
    if (!abierto || !mes) return;
    const controller = new AbortController();
    async function consultar() {
      try {
        const res = await apiFetch("/api/citas/rentabilidad?mes=" + encodeURIComponent(mes), { signal: controller.signal });
        const json = await res.json();
        if (!res.ok || json.mes !== mes) throw new Error(json.error || "Informe no disponible.");
        if (!controller.signal.aborted) mostrar(json);
      } catch (e) {
        if (!controller.signal.aborted) avisar(e instanceof Error ? e.message : "No se pudo consultar la agenda.");
      }
    }
    void consultar();
    return () => controller.abort();
  }, [mes, abierto, revision]);
  function limpiar() { mostrar(null); avisar(""); }
  return <div className="border-t border-slate-100 mt-2 pt-2">
    <button type="button" aria-expanded={abierto} className="text-teal-800 font-semibold cursor-pointer" onClick={() => { limpiar(); abrir(!abierto); }}>
      <i className="ri-bar-chart-2-line mr-2"/>{abierto ? "Cerrar informe" : "Ver rentabilidad mensual"}
    </button>
    {abierto && <div className="max-w-3xl py-3">
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <label>Mes de la agenda <input type="month" value={mes} className="border border-slate-300 rounded-lg p-2" onChange={e => { limpiar(); cambiar(e.target.value); }}/></label>
        <button type="button" className="underline" onClick={() => { limpiar(); refrescar(r => r+1); }}>Actualizar informe</button>
      </div>
      {error ? <p role="alert">{error}</p> : datos ? <ValorHuecos informe={datos}/> : <p role="status">{mes ? "Consultando agenda…" : "Selecciona un mes."}</p>}
    </div>}
  </div>;
}
