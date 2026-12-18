import { verificarPlantilla, type Revision } from "./plantilla-adelanto";
import { createHash } from "node:crypto";
import { DateTime } from "luxon";
import { respuestaAdelanto } from "./adelanto";
import { getServiceClient } from "./server-auth";
import { clearSlotsCache, comprobarCalendarioAdelanto, ErrorAgenda } from "./google-calendar";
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

type IntervaloGuardado = { inicio: string; fin: string; anterior: string; anterior_fin: string };
type Horario = { fecha: string; fecha_fin: string };

// En algunas instalaciones las citas son timestamp sin zona y las ofertas
// son timestamptz. Conservar la instantánea SQL para los bloqueos y utilizar
// los instantes reales de la agenda para Calendar y los mensajes.
export function horasDeAgenda(o: IntervaloGuardado, hueco: Horario, cita: Horario, zona: string) {
  function fecha(raw: string, guardada: string) {
    const local = DateTime.fromISO(raw, { zone: zona });
    const instante = DateTime.fromISO(guardada, { zone: "utc" });
    if (!local.isValid || !instante.isValid) return null;
    const sinZona = !/(Z|[+-]\d{2}:?\d{2})$/i.test(raw);
    if (sinZona) {
      const reloj = DateTime.fromISO(raw, { zone: "utc" });
      // No adivinar la hora durante los cambios de horario ni aceptar ediciones.
      if (local.getPossibleOffsets().length !== 1 || local.setZone("utc", { keepLocalTime: true }).toMillis() !== reloj.toMillis()) return null;
      if (reloj.toMillis() !== instante.toMillis() && local.toMillis() !== instante.toMillis()) return null;
    } else if (local.toMillis() !== instante.toMillis()) return null;
    return local.toUTC().toISO();
  }
  const inicio = fecha(hueco.fecha, o.inicio);
  const hasta = fecha(hueco.fecha_fin, o.fin);
  const anterior = fecha(cita.fecha, o.anterior);
  const anterior_fin = fecha(cita.fecha_fin, o.anterior_fin);
  if (!inicio || !hasta || !anterior || !anterior_fin || Date.parse(inicio) <= Date.now()) return null;
  const duracion = Date.parse(anterior_fin) - Date.parse(anterior);
  if (duracion <= 0 || duracion > Date.parse(hasta) - Date.parse(inicio) ||
      duracion !== Date.parse(o.anterior_fin) - Date.parse(o.anterior) ||
      Date.parse(anterior) < Date.parse(hasta)) return null;
  return { inicio, anterior, anterior_fin };
}

async function leerIntervalos(clinicId: number, origen: number, destino: number) {
  const { data, error } = await getServiceClient().from("citas_generadas_v2")
    .select("id_cita,fecha,fecha_fin,estado,telefono,id_googlecalendar,id_trabajador")
    .eq("id_clinica", clinicId).in("id_cita", [origen, destino]);
  if (error) throw new ErrorAgenda("No se pudieron leer los horarios originales.");
  const hueco = data?.find(c => Number(c.id_cita) === origen);
  const cita = data?.find(c => Number(c.id_cita) === destino);
  if (!hueco || !cita || !["cancelada","cancelled"].includes(hueco.estado?.toLowerCase()) ||
      !["confirmada","pendiente"].includes(cita.estado?.toLowerCase()) ||
      !hueco.id_trabajador || hueco.id_trabajador !== cita.id_trabajador) return null;
  return { hueco, cita };
}

async function emisor(clinicId: number) {
  const { data } = await getServiceClient().from("clinicas").select("*")
    .eq("id_clinica", clinicId).eq("activo", true).maybeSingle();
  const phone = String(data?.whatsapp_phone_number_id || data?.phone_number_id || "").trim();
  if (!data || !/^\d+$/.test(phone) || data.automation_enabled === false || data.whatsapp_connection_status === "disconnected") return null;
  return { phone, waba: String(data.whatsapp_waba_id || data.waba_id || "").trim(), nombre: data.nombre_clinica || "la clínica", zona: data.timezone || "Europe/Madrid" };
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
    const { data: filas, error: fallo } = await getServiceClient().from(tabla)
      .select("id,origen,destino,fin").eq("id_clinica", clinicId).eq("estado","preparada")
      .in("id", ofertas.map(o => o.oferta));
    if (fallo) throw fallo;
    let revision: Promise<Revision> | undefined;
    const consultar = () => revision ??= verificarPlantilla(clinica.waba);
    await Promise.allSettled(ofertas.map(async o => {
      const fila = filas?.find(f => f.id === o.oferta);
      if (!fila) return;
      const par = await leerIntervalos(clinicId, Number(fila.origen), Number(fila.destino));
      const horas = par && horasDeAgenda({ ...o, fin: fila.fin }, par.hueco, par.cita, clinica.zona);
      if (!horas || !par || Number(par.cita.id_trabajador) !== Number(o.profesional) ||
          normalizarTelefono(String(par.cita.telefono).replace(/\D/g, "").replace(/^00/, "")) !== o.telefono ||
          par.cita.id_googlecalendar !== o.evento) {
        await registrar(clinicId, o.oferta, { estado: "caducada" }, "preparada");
        return;
      }
      return enviarOferta(clinicId, clinica, { ...o, ...horas }, consultar);
    }));
  } catch (e: any) {
    console.error("[Adelantos] No se pudo preparar el hueco", e?.code || "configuración");
  }
}

async function enviarOferta(clinicId: number, clinica: NonNullable<Awaited<ReturnType<typeof emisor>>>, o: Propuesta, consultar: () => Promise<Revision>) {
  let mensaje: string | null = null;
  let calendario: string | null = "revisar";
  try {
    const doctor = await profesional(clinicId, o.profesional);
    await comprobarCalendarioAdelanto(doctor.calendario, o.evento, o.anterior, o.anterior_fin, o.inicio, fin(o));
    calendario = null;
    const fecha = DateTime.fromISO(o.inicio, { zone: clinica.zona });
    if (!fecha.isValid || fecha.toMillis() <= Date.now() ||
        !await puedeRecibirOpcionales(o.telefono, clinicId)) return false;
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
    if (!abierta || respuesta?.error) {
      const plantilla = await consultar();
      if (plantilla.compatible === false) return false;
      const anterior = DateTime.fromISO(o.anterior, { zone: clinica.zona });
      mensaje = enviado(await sendOfficialSlotRecoveryTemplate({
        to: o.telefono, patientName, clinicName: clinica.nombre, doctorName: doctor.nombre,
        newDate, newTime, offerId: o.oferta, phoneNumberId: clinica.phone, idioma: plantilla.idioma,
        original: plantilla.variables === 7 ? [anterior.toFormat("dd/MM/yyyy"), anterior.toFormat("HH:mm")] : undefined,
      }));
    } else {
      mensaje = enviado(respuesta);
    }
    return !!mensaje;
  } catch (e) {
    if (calendario) console.warn("[Adelantos]", e instanceof ErrorAgenda ? e.message : "No se pudo verificar el profesional");
    return false;
  } finally {
    await registrar(clinicId, o.oferta, {
      estado: mensaje ? "enviada" : "fallida", mensaje_id: mensaje, calendario,
    }, "preparada");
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
    .select("origen,destino,id_trabajador,inicio,fin,anterior,anterior_fin,estado,vence")
    .eq("id", accion.oferta).eq("id_clinica", clinicId)
    .eq("huella", "\\x" + createHash("sha256").update(telefono).digest("hex")).maybeSingle();
  if (error) return revisar();
  if (!o || o.estado !== "enviada" || Date.parse(o.vence) <= Date.now()) return cerrada();

  let mover: (() => Promise<void>) | null = null;
  let evento: string | null = null;
  let inicio = o.inicio;
  if (accion.aceptar) {
    try {
      const par = await leerIntervalos(clinicId, Number(o.origen), Number(o.destino));
      if (!par || normalizarTelefono(String(par.cita.telefono).replace(/\D/g, "").replace(/^00/, "")) !== telefono) return cerrada();
      const horas = horasDeAgenda(o, par.hueco, par.cita, clinica.zona);
      if (!horas) return cerrada();
      inicio = horas.inicio;
      evento = par.cita.id_googlecalendar || null;
      const doctor = await profesional(clinicId, o.id_trabajador);
      mover = await comprobarCalendarioAdelanto(doctor.calendario, evento, horas.anterior, horas.anterior_fin, inicio, fin(horas));
    } catch {
      await registrar(clinicId, accion.oferta, { calendario: "revisar" }, "enviada");
      return responder("No se ha podido comprobar el hueco en el calendario. No hemos adelantado la cita. Escribe RECEPCIÓN para consultarlo.");
    }
  }
  const { data: estado, error: fallo } = await db.rpc("responder_adelanto", {
    p_clinica: clinicId, p_oferta: accion.oferta, p_telefono: telefono, p_aceptar: accion.aceptar,
    p_evento: evento, p_recordatorio: reservaHaceDeRecordatorio(inicio, clinica.zona),
  });
  if (fallo) return revisar();
  if (estado === "rechazada") return responder("De acuerdo, has rechazado este adelanto. No hemos cambiado tu cita.");
  if (estado !== "aceptada") return cerrada();

  clearSlotsCache();
  const fecha = DateTime.fromISO(inicio, { zone: clinica.zona }).toFormat("dd/MM/yyyy 'a las' HH:mm");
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
    const verificable = o.estado === "fallida";
    return { destino: o.destino, verificable, profesional: o.id_trabajador, cita: aceptada ? o.destino : o.origen, aceptada, activa, revisar };
  });
  return { motivo, filas, zona: clinica?.zona || "Europe/Madrid" };
}

/** Revisar sin enviar. Solo el POST confirmado puede reservar un reintento individual. */
export async function revisarOferta(clinicId: number, origen: number, destino: number, enviar: boolean) {
  const db = getServiceClient();
  const clinica = await emisor(clinicId);
  if (!clinica || !habilitado(clinicId) || !process.env.META_APP_SECRET || !process.env.META_WA_ACCESS_TOKEN)
    return { disponible: false, detalle: "Comprueba la conexión y la activación de la clínica." };
  const { data: o, error } = await db.from(tabla).select("*").eq("id_clinica", clinicId)
    .eq("origen", origen).eq("destino", destino).order("creada", { ascending: false }).limit(1).maybeSingle();
  if (error || !o) return { disponible: false, detalle: "No se encontró la oferta en esta clínica." };
  const plantilla = await verificarPlantilla(clinica.waba);
  const cerrar = (detalle: string) => ({ disponible: false, detalle, plantilla: plantilla.detalle });
  if (o.estado !== "fallida") return cerrar("Esta oferta ya no está pendiente de revisión.");
  if (o.mensaje_id) return cerrar("Meta aceptó el mensaje y después notificó un fallo de entrega. No se volverá a enviar.");
  if (o.calendario !== "revisar") return cerrar("No consta un envío confirmado. Para evitar duplicados, el reintento está bloqueado.");
  if (!(Date.parse(o.vence) > Date.now())) return cerrar("La oferta ya ha caducado.");
  const { data: citas, error: fallo } = await db.from("citas_generadas_v2").select("*")
    .eq("id_clinica", clinicId).in("id_cita", [origen, destino]);
  const h = citas?.find(c => Number(c.id_cita) === origen);
  const c = citas?.find(c => Number(c.id_cita) === destino);
  if (fallo || !h || !c || !["cancelada", "cancelled"].includes(h.estado?.toLowerCase()) ||
      !["confirmada", "pendiente"].includes(c.estado?.toLowerCase()) ||
      [h,c].some(x => Number(x.id_trabajador) !== Number(o.id_trabajador) ||
        String(x.id_gabinete ?? "") !== String(o.gabinete ?? "")) ||
      String(c.id_cliente ?? "") !== String(o.cliente ?? ""))
    return cerrar("Las citas ya no coinciden con la oferta original.");
  const horas = horasDeAgenda(o, h, c, clinica.zona);
  if (!horas) return cerrar("El intervalo original ha cambiado, es ambiguo o ya pasó.");
  const numero = (t: unknown) => normalizarTelefono(String(t || "").replace(/\D/g, "").replace(/^00/, ""));
  const telefono = numero(c.telefono);
  if (!telefono || numero(h.telefono) === telefono ||
      o.huella !== "\\x" + createHash("sha256").update(telefono).digest("hex") ||
      !await puedeRecibirOpcionales(telefono, clinicId))
    return cerrar("El destinatario ha cambiado o no se pueden enviar avisos opcionales.");
  const { data: ocupacion, error: agenda } = await db.from("citas_generadas_v2").select("*")
    .eq("id_clinica", clinicId).lt("fecha", fin(o))
    .or("fecha_fin.gt." + new Date(o.inicio).toISOString() + ",and(fecha_fin.is.null,fecha.gt." +
      new Date(Date.parse(o.inicio) - 3600000).toISOString() + ")").limit(100);
  if (agenda || !ocupacion || ocupacion.length >= 100) return cerrar("No se pudo verificar la agenda de ClinicNova.");
  if (ocupacion.some(x => !["cancelada","cancelled"].includes(x.estado?.toLowerCase()) &&
      (Number(x.id_trabajador) === Number(o.id_trabajador) || numero(x.telefono) === telefono ||
       (o.gabinete != null && String(x.id_gabinete) === o.gabinete))))
    return cerrar("El intervalo ya está ocupado en ClinicNova.");

  const candidato: Propuesta = { oferta: o.id, telefono, paciente: c.nombre_cliente,
    ...horas, profesional: o.id_trabajador,
    evento: c.id_googlecalendar || null };
  try {
    const doctor = await profesional(clinicId, o.id_trabajador);
    await comprobarCalendarioAdelanto(doctor.calendario, candidato.evento, horas.anterior, horas.anterior_fin, horas.inicio, fin(horas));
  } catch (e) {
    return cerrar(e instanceof ErrorAgenda ? e.message : "No se pudo verificar el profesional y su calendario.");
  }
  const abierta = await isCustomer24hWindowOpen(telefono, clinica.phone);
  if (!abierta && plantilla.compatible === false) return cerrar("El hueco está libre. La plantilla requiere revisión.");
  if (!enviar) return { disponible: true, plantilla: plantilla.detalle,
    detalle: "Hueco libre y citas verificadas. " +
      DateTime.fromISO(horas.anterior, { zone: clinica.zona }).toFormat("dd/MM HH:mm") + " → " +
      DateTime.fromISO(horas.inicio, { zone: clinica.zona }).toFormat("dd/MM HH:mm") + ". " + (abierta ? "Se intentarán botones interactivos." : "Se usará la plantilla de WhatsApp.") };

  // El cambio condicional impide dos envíos por doble clic o peticiones concurrentes.
  const { data: ganadora, error: errorGanadora } = await db.from(tabla).select("id")
    .eq("id_clinica", clinicId).eq("origen", origen).eq("inicio", o.inicio).eq("estado","aceptada").maybeSingle();
  if (ganadora || errorGanadora) return cerrar("El hueco ya está adjudicado o no se pudo comprobar.");
  const { data: turno, error: bloqueo } = await db.from(tabla).update({ estado: "preparada", calendario: null })
    .eq("id_clinica",clinicId).eq("id",o.id).eq("estado","fallida").eq("calendario","revisar")
    .is("mensaje_id",null).gt("vence",new Date().toISOString()).select("id").maybeSingle();
  if (bloqueo || !turno) return cerrar("El reintento ya se ha procesado o la oferta ha caducado.");
  const ok = await enviarOferta(clinicId, clinica, candidato, async () => plantilla);
  return { ...cerrar(ok ? "Meta ha aceptado el envío. Falta confirmar la entrega." :
    "No se ha podido confirmar el envío. Actualiza la agenda antes de volver a intentarlo."), enviado: ok };
}
