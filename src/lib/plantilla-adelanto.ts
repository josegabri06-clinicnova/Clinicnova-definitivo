type Componente = { type: string; text?: string; format?: string; buttons?: { type: string; text?: string }[] };
type Plantilla = { name: string; language: string; status: string; components?: Componente[] };
export type Revision = { compatible: boolean | null; detalle: string; idioma?: string; variables?: number };
const nombre = "adelanto_cita_prioritaria";

export function revisarFormato(plantillas: Plantilla[]): Revision {
  const candidatas = plantillas.filter(t => t.name === nombre && /^es(_[A-Z]{2})?$/.test(t.language));
  const aprobadas = candidatas.filter(t => t.status === "APPROVED");
  const t = aprobadas.find(t => t.language === "es") || aprobadas.find(t => t.language === "es_ES")
    || (aprobadas.length === 1 ? aprobadas[0] : null);
  if (!t) return { compatible: false, detalle: aprobadas.length ? "Hay varias variantes en español. Revisa el idioma."
    : "No se encontró adelanto_cita_prioritaria aprobada en español en esta cuenta." };
  const partes = t.components || [];
  const cuerpo = partes.find(c => c.type === "BODY")?.text || "";
  const posiciones = Array.from(cuerpo.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g), m => m[1]);
  const botones = partes.find(c => c.type === "BUTTONS")?.buttons || [];
  const formato = t.language + " · " + posiciones.length + " variables · " + botones.length + " botones";
  const cabecera = partes.find(c => c.type === "HEADER");
  if (!["12345","1234567"].includes(posiciones.join("")) || ![5,7].includes(posiciones.length) ||
      (cabecera && (cabecera.format !== "TEXT" || cabecera.text?.includes("{{")))) {
    return { compatible: false, detalle: formato + ". El cuerpo o la cabecera requieren otros parámetros." };
  }
  if (botones.length !== 2 || botones.some(b => b.type !== "QUICK_REPLY") ||
      !/adelant|acept|\bs[ií]\b/i.test(botones[0].text || "") || !/mantener|conservar|\bno\b|rechaz/i.test(botones[1].text || "")) {
    return { compatible: false, detalle: formato + ". Se esperan dos respuestas rápidas, primero adelantar y después mantener." };
  }
  return { compatible: true, detalle: "Aprobada · " + formato, idioma: t.language, variables: posiciones.length };
}

// Solo metadatos de la cuenta vinculada. No se envían variables del paciente en esta consulta.
export async function verificarPlantilla(waba: string): Promise<Revision> {
  const token = process.env.META_WA_ACCESS_TOKEN;
  if (!token || !/^\d+$/.test(waba)) return { compatible: null, detalle: "Falta el identificador de cuenta de WhatsApp Business o el token." };
  try {
    const params = new URLSearchParams({ name: nombre, fields: "name,status,language,components", limit: "100" });
    const res = await fetch("https://graph.facebook.com/v21.0/" + waba + "/message_templates?" + params, {
      headers: { Authorization: "Bearer " + token }, cache: "no-store", signal: AbortSignal.timeout(4500),
    });
    const body = await res.json();
    if (res.ok && Array.isArray(body.data)) return revisarFormato(body.data);
    return { compatible: null, detalle: "Meta no permitió consultar la plantilla. Revisa el acceso a la cuenta." };
  } catch {
    return { compatible: null, detalle: "No se pudo consultar la plantilla en Meta." };
  }
}
