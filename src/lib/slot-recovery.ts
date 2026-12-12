import { createHash } from "node:crypto";
import { DateTime } from "luxon";
import { respuestaAdelanto } from "./adelanto";
import { getServiceClient } from "./server-auth";
import { clearSlotsCache, comprobarCalendarioAdelanto } from "./google-calendar";
import { normalizarTelefono, puedeRecibirOpcionales, PIE_BAJA } from "./privacidad-paciente";
import { reservaHaceDeRecordatorio } from "./recordatorios-cita";
import { sendInteractiveButtons, sendTextMessage, sendOfficialSlotRecoveryTemplate, isCustomer24hWindowOpen } from "./whatsapp";

type Propuesta = {
  oferta: string; telefono: string; paciente: string | null; inicio: string;
  anterior: string; anterior_fin: string; profesional: number; evento: string | null;
};

const tabla = "ofertas_adelanto";
function habilitado(clinicId: number) {
  const filtro = process.env.ADELANTOS_CLINICAS?.trim();
  return process.env.ACTIVAR_ADELANTOS === "true" &&
    (!filtro || filtro.split(",").some(id => id.trim() === String(clinicId)));
}
const enviado = (r: any): string | null => !r?.error && r?.messages?.[0]?.id || null;
const fin = (o: Pick<Propuesta, "inicio" | "anterior" | "anterior_fin">) =>
  new Date(Date.parse(o.inicio) + (Date.parse(o.anterior_fin) - Date.parse(o.anterior))).toISOString();

async function emisor(clinicId: number) {
  const { data } = await getServiceClient().from("clinicas").select("*")
    .eq("id_clinica", clinicId).eq("activo", true).maybeSingle();
  const phone = String(data?.whatsapp_phone_number_id || data?.phone_number_id || "").trim();
  if (!data || !/^\d+$/.test(phone) || data.automation_enabled === false) return null;
  return { phone, nombre: data.nombre_clinica || "la clínica", zona: data.timezone || "Europe/Madrid" };
}

async function profesional(clinicId: number, workerId: number) {
  const { data } = await getServiceClient().from("trabajadores_v2").select("*")
    .eq("id_clinica", clinicId).eq("id_trabajador", workerId).maybeSingle();
  if (!data || data.activo === false) throw new Error("Profesional no disponible");
  return { nombre: data.nombre || "el especialista", calendario: data.id_calendario_google || null };
}

async function registrar(clinicId: number, id: string, cambios: Record<string, unknown>, estado: string) {
  const { error } = await getServiceClient().from(tabla).update(cambios)
    .eq("id_clinica", clinicId).eq("id", id).eq("estado", estado);
  if (error) console.error("[Adelantos] No se pudo registrar el resultado", error.code);
}

// Cada cancelación se prepara una sola vez, incluso si se repite el webhook.
export async function triggerSlotRecovery({ clinicId, cancelledAppointmentId }: {
  clinicId: number; cancelledAppointmentId: string | number;
}) {
  if (!habilitado(clinicId) || !process.env.META_APP_SECRET || !process.env.META_WA_ACCESS_TOKEN || !clinicId || !cancelledAppointmentId) return;
  try {
    const clinica = await emisor(clinicId);
    if (!clinica) return;
    const { data, error } = await getServiceClient().rpc("preparar_adelantos", {
      p_clinica: clinicId, p_origen: cancelledAppointmentId,
    });
    if (error) throw error;
    const ofertas = (data || []) as Propuesta[];
    if (!ofertas.length) return;
    await Promise.allSettled(ofertas.map(async o => {
      let mensaje: string | null = null;
      let calendario: string | null = "revisar";
      try {
        const doctor = await profesional(clinicId, o.profesional);
        await comprobarCalendarioAdelanto(doctor.calendario, o.evento, o.anterior, o.anterior_fin, o.inicio, fin(o));
        calendario = null;
        const fecha = DateTime.fromISO(o.inicio, { zone: clinica.zona });
        if (!fecha.isValid || fecha.toMillis() <= Date.now() ||
            !await puedeRecibirOpcionales(o.telefono, clinicId)) return;
        const newDate = fecha.toFormat("dd/MM/yyyy");
        const newTime = fecha.toFormat("HH:mm");
        const patientName = o.paciente?.trim() || "paciente";
        const abierta = await isCustomer24hWindowOpen(o.telefono, clinica.phone);
        const respuesta = abierta ? await sendInteractiveButtons(o.telefono,
          `Hola, ${patientName}. En ${clinica.nombre} se ha liberado el ${newDate} a las ${newTime} con ${doctor.nombre}. ` +
          `¿Quieres adelantar tu cita del ${DateTime.fromISO(o.anterior, { zone: clinica.zona }).toFormat("dd/MM 'a las' HH:mm")}? ` +
          "Espera la confirmación antes de cambiar tus planes." + PIE_BAJA,
          [{ id: "rec_yes_" + o.oferta, title: "Sí, adelantar cita" },
           { id: "rec_no_" + o.oferta, title: "Mantener mi cita" }], undefined, undefined, clinica.phone) : null;
        // No reintentar un envío de resultado incierto. Meta puede haberlo recibido.
        mensaje = !abierta || respuesta?.error ? enviado(await sendOfficialSlotRecoveryTemplate({
          to: o.telefono, patientName, clinicName: clinica.nombre, doctorName: doctor.nombre,
          newDate, newTime, offerId: o.oferta, phoneNumberId: clinica.phone,
        })) : enviado(respuesta);
      } finally {
        await registrar(clinicId, o.oferta, {
          estado: mensaje ? "enviada" : "fallida", mensaje_id: mensaje, calendario,
        }, "preparada");
      }
    }));
  } catch (e: any) {
    console.error("[Adelantos] No se pudo preparar el hueco", e?.code || "configuración");
  }
}

export async function responderAdelanto(button: string, from: string, clinicId: number, phoneId: string) {
  const responder = (texto: string) => sendTextMessage(from, texto, phoneId);
  const cerrada = () => responder("Esta oferta ya no está disponible. Este mensaje no ha cambiado tu cita. Escribe RECEPCIÓN si necesitas comprobarla.");
  const revisar = () => responder("No puedo verificar el adelanto ahora. Espera la confirmación de recepción antes de cambiar tus planes.");
  const accion = respuestaAdelanto(button);
  if (!accion || !habilitado(clinicId)) return cerrada();
  const clinica = await emisor(clinicId);
  if (!clinica || clinica.phone !== phoneId) return;
  const db = getServiceClient();
  const telefono = normalizarTelefono(from);
  const { data: o, error } = await db.from(tabla)
    .select("destino,id_trabajador,inicio,anterior,anterior_fin,estado,vence")
    .eq("id", accion.oferta).eq("id_clinica", clinicId)
    .eq("huella", "\\x" + createHash("sha256").update(telefono).digest("hex")).maybeSingle();
  if (error) return revisar();
  if (!o || o.estado !== "enviada" || Date.parse(o.vence) <= Date.now()) return cerrada();

  let mover: (() => Promise<void>) | null = null;
  let evento: string | null = null;
  if (accion.aceptar) {
    const { data: cita, error: fallo } = await db.from("citas_generadas_v2")
      .select("id_googlecalendar,telefono").eq("id_clinica", clinicId).eq("id_cita", o.destino).maybeSingle();
    if (fallo) return revisar();
    if (!cita || normalizarTelefono(String(cita.telefono).replace(/^00/, "")) !== telefono) return cerrada();
    evento = cita.id_googlecalendar || null;
    try {
      const doctor = await profesional(clinicId, o.id_trabajador);
      mover = await comprobarCalendarioAdelanto(doctor.calendario, evento, o.anterior, o.anterior_fin, o.inicio, fin(o));
    } catch {
      await registrar(clinicId, accion.oferta, { calendario: "revisar" }, "enviada");
      return responder("No se ha podido comprobar el hueco en el calendario. No hemos adelantado la cita. Escribe RECEPCIÓN para consultarlo.");
    }
  }
  const { data: estado, error: fallo } = await db.rpc("responder_adelanto", {
    p_clinica: clinicId, p_oferta: accion.oferta, p_telefono: telefono, p_aceptar: accion.aceptar,
    p_evento: evento, p_recordatorio: reservaHaceDeRecordatorio(o.inicio, clinica.zona),
  });
  if (fallo) return revisar();
  if (estado === "rechazada") return responder("De acuerdo, has rechazado este adelanto. No hemos cambiado tu cita.");
  if (estado !== "aceptada") return cerrada();

  clearSlotsCache();
  const fecha = DateTime.fromISO(o.inicio, { zone: clinica.zona }).toFormat("dd/MM/yyyy 'a las' HH:mm");
  const [calendario, aviso] = await Promise.allSettled([
    mover ? mover() : Promise.resolve(),
    responder(`✅ Adelanto confirmado en ${clinica.nombre} para el ${fecha}. Esta hora sustituye a la cita anterior.`),
  ]);
  const mensaje = aviso.status === "fulfilled" ? enviado(aviso.value) : null;
  await registrar(clinicId, accion.oferta, {
    calendario: !mover ? "sin_google" : calendario.status === "fulfilled" ? "ok" : "revisar",
    aviso: mensaje ? "ok" : "revisar", confirmacion_id: mensaje,
  }, "aceptada");
  return aviso.status === "fulfilled" ? aviso.value : null;
}

export async function falloEntregaAdelanto(clinicId: number, messageId: string) {
  if (!messageId) return;
  const db = getServiceClient();
  await Promise.all([
    db.from(tabla).update({ estado: "fallida" }).eq("id_clinica", clinicId)
      .eq("mensaje_id", messageId).eq("estado", "enviada"),
    db.from(tabla).update({ aviso: "revisar" }).eq("id_clinica", clinicId)
      .eq("confirmacion_id", messageId).eq("estado", "aceptada"),
  ]);
}

/** Resumen de los últimos 14 días. Solo se exponen al panel referencias de agenda. */
export async function actividadAdelantos(clinicId: number) {
  const db = getServiceClient();
  const { data, error } = await db.from(tabla)
    .select("id_trabajador,origen,destino,estado,vence,creada,calendario,aviso")
    .eq("id_clinica", clinicId).gte("creada", new Date(Date.now() - 14 * 86400000).toISOString())
    .order("creada", { ascending: false }).limit(500);
  const clinica = await emisor(clinicId);
  const motivo = !process.env.SUPABASE_SERVICE_ROLE_KEY ? "Falta la clave de servidor de Supabase"
    : error ? "Revisar la migración de adelantos y los permisos de Supabase"
    : !habilitado(clinicId) ? "Envíos pausados"
    : !clinica || !process.env.META_WA_ACCESS_TOKEN || !process.env.META_APP_SECRET ? "Revisar la conexión de WhatsApp"
    : null;
  const filas = (data || []).map(o => {
    const aceptada = o.estado === "aceptada";
    const activa = o.estado === "enviada" && Date.parse(o.vence) > Date.now();
    const revisar = [
      o.calendario === "revisar" || (aceptada && o.calendario === "pendiente") ? "Verificar Google Calendar" : "",
      o.aviso === "revisar" || (aceptada && o.aviso === "pendiente") ? "Comprobar confirmación al paciente" : "",
      (o.estado === "fallida" && !o.calendario) || (o.estado === "preparada" && Date.now() - Date.parse(o.creada) > 120000)
        ? "Oferta sin envío confirmado" : "",
    ].filter(Boolean).join(" · ");
    return { profesional: o.id_trabajador, cita: aceptada ? o.destino : o.origen, aceptada, activa, revisar };
  });
  return { motivo, filas, zona: clinica?.zona || "Europe/Madrid" };
}
