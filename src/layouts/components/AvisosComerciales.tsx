import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "@/utils/api-client";

export type Resumen = { pendientes: number; vencidas: number; canales: { email: boolean; whatsapp: boolean } };

export default function AvisosComerciales() {
  const [datos, actualizar] = useState<Resumen | null>(null);
  useEffect(() => {
    let activa = true;
    let version = 0;
    async function consultar() {
      if (document.hidden) return;
      const solicitud = ++version;
      try {
        const res = await apiFetch("/api/admin/solicitudes?resumen=1", { cache: "no-store" });
        if (!res.ok) throw new Error();
        const resumen: Resumen = await res.json();
        if (activa && solicitud === version) {
          actualizar(resumen);
          window.dispatchEvent(new CustomEvent("cn-revisar-bandeja", { detail: resumen }));
        }
      } catch {
        if (activa && solicitud === version) {
          actualizar(null);
          window.dispatchEvent(new CustomEvent("cn-revisar-bandeja", { detail: null }));
        }
      }
    }
    void consultar();
    const timer = window.setInterval(consultar, 60000);
    window.addEventListener("cn-cambio-solicitud", consultar);
    document.addEventListener("visibilitychange", consultar);
    return () => {
      activa = false;
      window.clearInterval(timer);
      window.removeEventListener("cn-cambio-solicitud", consultar);
      document.removeEventListener("visibilitychange", consultar);
    };
  }, []);

  if (!datos || (datos.pendientes === 0 && datos.vencidas === 0)) {
    return null;
  }

  return (
    <Link
      to="/admin/solicitudes"
      className="flex items-center justify-center gap-3 bg-sky-50 border-b border-sky-100 px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-sky-900 hover:bg-sky-100 transition-colors flex-shrink-0"
    >
      <span className="inline-flex items-center gap-1">
        <i aria-hidden="true" className="ri-inbox-2-line" />
        Demos
      </span>
      <span role="status" className="inline-flex items-center gap-2.5">
        {datos.pendientes > 0 && <span>{datos.pendientes} pendientes</span>}
        {datos.vencidas > 0 && <span className="text-amber-900">{datos.vencidas} por revisar</span>}
      </span>
      <i aria-hidden="true" className="ri-arrow-right-line" />
    </Link>
  );
}
