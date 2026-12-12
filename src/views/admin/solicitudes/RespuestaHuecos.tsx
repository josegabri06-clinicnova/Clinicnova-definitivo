import { useState } from "react";
import { planesSede } from "@/lib/valor-huecos";
import type { Fase } from "@/lib/solicitudes-demo";

export default function RespuestaHuecos({ fase, comparativa = false }: { fase: Fase; comparativa?: boolean }) {
  const [plan, elegir] = useState<keyof typeof planesSede>("esencial");
  const [copiado, indicar] = useState("");
  if (fase === "cerrada" || fase === "excluida" || fase === "reservada") return null;
  const oferta = planesSede[plan];
  const propuesta = fase === "realizada";
  const texto = propuesta
    ? "Gracias por la reunión. Para una sede de hasta " + (plan === "esencial" ? 2 : 6) +
      " profesionales, la tarifa estándar del plan " + oferta.nombre + " es de " + oferta.cuota +
      " €/mes y " + oferta.alta + " € de alta (" + (oferta.cuota + oferta.alta) +
      " € el primer mes, sin IVA, antes de extras). Incluye 2.000 mensajes mensuales por sede. El exceso se cobra al coste de Meta. " +
      "Antes de activar, proponemos validar la agenda, el número de WhatsApp y los permisos con recepción. " +
      "Al cierre del mes revisaremos los minutos recuperados y si las horas liberadas generaron visitas adicionales. ¿Quién podría validar el circuito con nosotros?"
    : comparativa
    ? "Hola, gracias por pedir la demo desde nuestra comparativa dental. ¿Qué programa de citas utilizáis y cuántos gabinetes tenéis? En 15 minutos podemos simular una cancelación, comprobar qué pasa si dos personas aceptan la misma hora y calcular el coste del primer año. ¿Qué día y franja os vienen bien? Usaremos datos ficticios."
    : "Hola, gracias por solicitar una demostración de ClinicNova. Podemos ver en 15 minutos cómo ofrecer una cancelación por WhatsApp y calcular cuántas visitas adicionales cubrirían el coste. " +
      "¿Qué agenda utilizáis, cuántos profesionales reciben citas y qué franja os viene bien? No necesitamos datos de pacientes. Podéis probar el ejemplo aquí https://clinic-nova.com/clinicas-dentales?utm_campaign=huecos";
  return <details className="mt-4">
    <summary className="cursor-pointer font-semibold text-teal-800">{propuesta ? "Preparar propuesta tras la demo" : "Preparar respuesta a la solicitud"}</summary>
    {propuesta && <label className="mt-3">Plan orientativo<select value={plan} onChange={e => { elegir(e.target.value as keyof typeof planesSede); indicar(""); }}>
      <option value="esencial">Esencial</option><option value="clinica">Clínica</option>
    </select></label>}
    <p>{texto}</p>
    <small>Revisa permisos, duplicados y condiciones antes de usarlo. No se envía nada.</small>
    <button type="button" className="mt-2" onClick={async () => {
      try { await navigator.clipboard.writeText(texto); indicar("Borrador copiado."); }
      catch { indicar("Selecciona el texto para copiarlo manualmente."); }
    }}>Copiar borrador</button>
    <small role="status">{copiado}</small>
  </details>;
}
