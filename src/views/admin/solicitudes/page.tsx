import { useDoctorSession } from "@/context/DoctorSessionContext";
import { useIsSuperAdmin } from "@/hooks/useIsSuperAdmin";
import { apiFetch } from "@/utils/api-client";
import { type Fuente } from "@/lib/solicitudes-demo";
import Bandeja from "./Bandeja";

async function consultar(sufijo: string, init?: RequestInit) {
  const res = await apiFetch("/api/admin/solicitudes" + sufijo,{...init,cache:"no-store"});
  const data = await res.json().catch(()=>null);
  if (!res.ok || !data) throw new Error(data?.error || "No se pudo acceder a las solicitudes.");
  return data;
}
const fuente: Fuente = {
  listar: (filtro,pagina) => consultar(`?filtro=${filtro}&pagina=${pagina}`),
  contacto: id => consultar(`?id=${id}`),
  guardar: cambio => consultar("", {method:"PATCH",body:JSON.stringify(cambio)}),
};
export default function Solicitudes() {
  const {isDoctorMode} = useDoctorSession();
  const {loading,isSuperAdmin} = useIsSuperAdmin();
  if (loading) return <p>Comprobando acceso…</p>;
  if (!isSuperAdmin || isDoctorMode) return <p>Solo para la dirección de ClinicNova.</p>;
  return <Bandeja fuente={fuente} />;
}
