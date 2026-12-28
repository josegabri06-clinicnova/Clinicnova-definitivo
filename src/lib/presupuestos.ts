import { randomBytes } from "crypto";
import { getClinicByPhoneOrId } from "./supabase";
import { obtenerEmojiClinica } from "./especialidades-clinica";
import { BASE_ENLACES_PACIENTE } from "./enlaces-paciente";
import { urlPortal } from "./enlaces-firmados";
import { isCustomer24hWindowOpen, sendCtaUrlMessage, sendTemplateMessage, sendOfficialWelcomePortalTemplate, sendTextMessage } from "./whatsapp";

export type EstadoPresupuesto = "borrador" | "enviado" | "visto" | "aceptado" | "rechazado" | "caducado";

export interface LineaPresupuesto {
  concepto: string;
  cantidad: number;
  precio_unitario: number;
  descuento_pct?: number;
}

export interface Presupuesto {
  id: number;
  id_clinica: number;
  id_cliente: number | null;
  numero: string | null;
  paciente_nombre: string;
  paciente_telefono: string;
  doctor_nombre: string | null;
  titulo: string;
  lineas: LineaPresupuesto[];
  subtotal: number;
  descuento_total: number;
  total: number;
  financiacion_texto: string | null;
  notas_paciente: string | null;
  notas_internas: string | null;
  estado: EstadoPresupuesto;
  token: string;
  valido_hasta: string | null;
  enviado_at: string | null;
  visto_at: string | null;
  respondido_at: string | null;
  aceptacion_nombre: string | null;
  motivo_rechazo: string | null;
  recordatorios_enviados: number;
  ultimo_recordatorio_at: string | null;
  proximo_recordatorio_at: string | null;
  creado_por: string | null;
  created_at: string;
  updated_at: string;
}

/** Días tras el envío en los que se manda cada recordatorio automático (3, 7 y 15). */
export const RECORDATORIO_DIAS = [3, 7, 15];

export const SITE_URL = BASE_ENLACES_PACIENTE;

export function generarToken(): string {
  return randomBytes(18).toString("base64url");
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Normaliza las líneas recibidas del cliente y calcula importes en el servidor (nunca se confía en el total enviado). */
export function calcularTotales(rawLineas: unknown): { lineas: LineaPresupuesto[]; subtotal: number; descuento_total: number; total: number } {
  const lineas: LineaPresupuesto[] = (Array.isArray(rawLineas) ? rawLineas : [])
    .map((l: Partial<Record<keyof LineaPresupuesto, unknown>>) => ({
      concepto: String(l?.concepto ?? "").trim().slice(0, 200),
      cantidad: Math.max(1, Math.min(999, Math.round(Number(l?.cantidad) || 1))),
      precio_unitario: Math.max(0, r2(Number(l?.precio_unitario) || 0)),
      descuento_pct: Math.max(0, Math.min(100, Number(l?.descuento_pct) || 0)),
    }))
    .filter((l) => l.concepto.length > 0)
    .slice(0, 50);

  let subtotal = 0;
  let descuento = 0;
  for (const l of lineas) {
    const bruto = l.cantidad * l.precio_unitario;
    subtotal += bruto;
    descuento += bruto * ((l.descuento_pct || 0) / 100);
  }
  return { lineas, subtotal: r2(subtotal), descuento_total: r2(descuento), total: r2(subtotal - descuento) };
}

export function formatEuros(n: number): string {
  return new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(Number(n) || 0);
}

export function urlPublica(token: string): string {
  return `${SITE_URL}/presupuesto/${token}`;
}

/** Fecha del próximo recordatorio según los ya enviados, contando desde el envío. null = no quedan. */
export function calcularProximoRecordatorio(enviadoAt: string | Date, enviados: number): string | null {
  const dias = RECORDATORIO_DIAS[enviados];
  if (dias === undefined) return null;
  const base = new Date(enviadoAt).getTime();
  return new Date(base + dias * 24 * 60 * 60 * 1000).toISOString();
}

function primerNombre(nombre: string): string {
  return (nombre || "").trim().split(/\s+/)[0] || "";
}

/**
 * Envía (o recuerda) el presupuesto por WhatsApp.
 * - Dentro de la ventana de 24h: tarjeta interactiva con botón "Ver presupuesto".
 * - Fuera de la ventana: plantilla oficial `presupuesto_pendiente` (debe estar aprobada en Meta).
 */
export async function enviarPresupuestoWhatsApp(p: Presupuesto, modo: "envio" | "recordatorio"): Promise<{ ok: boolean; canal: string; error?: string }> {
  const clinic = await getClinicByPhoneOrId(p.id_clinica);
  if (clinic.activo === false || clinic.automation_enabled === false) {
    return { ok: false, canal: "ninguno", error: "La automatización de WhatsApp está desactivada para esta clínica." };
  }
  const phoneId = clinic.phone_number_id;
  const telefono = (p.paciente_telefono || "").replace(/\D/g, "");
  if (!telefono) return { ok: false, canal: "ninguno", error: "El paciente no tiene teléfono." };
  const telefonoIntl = telefono.length === 9 ? `34${telefono}` : telefono;

  const nombre = primerNombre(p.paciente_nombre);
  const importe = formatEuros(p.total);
  const url = urlPublica(p.token);

  const ventanaAbierta = await isCustomer24hWindowOpen(telefonoIntl, phoneId);
  if (ventanaAbierta) {
    const cuerpo = modo === "envio"
      ? `¡Hola${nombre ? `, *${nombre}*` : ""}! 👋\n\nTe enviamos tu presupuesto de *${p.titulo}* por un importe de *${importe}*.` +
        (p.financiacion_texto ? `\n\n💳 *Financiación:* ${p.financiacion_texto}` : "") +
        `\n\nPuedes revisarlo con calma y aceptarlo desde el botón. Si tienes cualquier duda, respóndenos aquí mismo.`
      : `¡Hola${nombre ? `, *${nombre}*` : ""}! 👋\n\nTe recordamos que tienes pendiente tu presupuesto de *${p.titulo}* (${importe}).` +
        (p.financiacion_texto ? `\n\n💳 ${p.financiacion_texto}` : "") +
        `\n\n¿Te surge alguna duda? Respóndenos y te ayudamos encantados.`;
    const res = await sendCtaUrlMessage({
      to: telefonoIntl,
      header: `${obtenerEmojiClinica(clinic)} ${clinic.nombre_clinica}`.slice(0, 60),
      body: cuerpo,
      footer: "Presupuesto personalizado",
      buttonText: "Ver presupuesto",
      url,
      phoneNumberId: phoneId,
    });
    if (res.ok) return { ok: true, canal: "interactivo" };
    console.warn("[Presupuestos] cta_url rechazado, se intenta plantilla oficial:", res.data);
  }

  const tpl = (await sendTemplateMessage({
    to: telefonoIntl,
    templateName: "presupuesto_pendiente",
    languageCode: "es",
    phoneNumberId: phoneId,
    components: [
      {
        type: "body",
        parameters: [
          { type: "text", text: nombre || "paciente" },
          { type: "text", text: p.titulo.slice(0, 60) },
          { type: "text", text: clinic.nombre_clinica },
          { type: "text", text: importe },
        ],
      },
      { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: p.token }] },
    ],
  })) as { error?: { message?: string } } | null;
  if (tpl && !tpl.error) return { ok: true, canal: "plantilla" };

  const detalle = tpl?.error?.message || "Meta rechazó el envío";
  return {
    ok: false,
    canal: "plantilla",
    error: `No se pudo entregar por WhatsApp (${detalle}). Comprueba que la plantilla "presupuesto_pendiente" esté aprobada o copia el enlace y envíalo manualmente.`,
  };
}

/** Teléfono del paciente en formato internacional sin "+" (9 dígitos españoles → 34XXXXXXXXX). */
export function telefonoInternacional(telefono: string): string {
  return String(telefono || "").replace(/\D/g, "").replace(/^(\d{9})$/, "34$1");
}

/** Enlace al Portal del Paciente para reservar la primera sesión tras aceptar. */
export function urlReservaTrasAceptar(p: Pick<Presupuesto, "id_clinica" | "paciente_telefono" | "paciente_nombre">): string {
  return urlPortal(p.id_clinica, telefonoInternacional(p.paciente_telefono), { nombre: p.paciente_nombre });
}

/**
 * WhatsApp que recibe el paciente justo después de aceptar un presupuesto:
 * le da las gracias, le recuerda qué ha aceptado y le lleva a reservar la primera sesión.
 * Con la ventana de 24 h cerrada se usa la plantilla aprobada `bienvenida_portal_paciente`.
 */
export async function enviarAceptacionWhatsApp(p: Presupuesto): Promise<{ ok: boolean; canal: string }> {
  const clinic = await getClinicByPhoneOrId(p.id_clinica);
  const to = telefonoInternacional(p.paciente_telefono);
  const url = urlReservaTrasAceptar(p);
  const clinicName = clinic.nombre_clinica || "la clínica";
  const nombre = (p.paciente_nombre || "").trim().split(/\s+/)[0] || "";

  const body =
    `¡Gracias${nombre ? `, *${nombre}*` : ""}! Hemos recibido tu aceptación:\n\n` +
    `📄 *${p.titulo}*${p.numero ? ` (${p.numero})` : ""}\n` +
    `💶 Total: *${formatEuros(p.total)}*` +
    (p.financiacion_texto ? `\n💳 ${p.financiacion_texto}` : "") +
    `\n\nEl siguiente paso es reservar la primera sesión. Elige el día y la hora que mejor te vengan:`;

  if (await isCustomer24hWindowOpen(to, clinic.phone_number_id)) {
    const res = await sendCtaUrlMessage({
      to,
      header: "✅ Presupuesto aceptado",
      body,
      footer: clinicName,
      buttonText: "Reservar 1ª sesión",
      url,
      phoneNumberId: clinic.phone_number_id,
    });
    if (res.ok) return { ok: true, canal: "cta_url" };
  }

  try {
    const res = await sendOfficialWelcomePortalTemplate({
      to,
      phoneNumberId: clinic.phone_number_id,
      clinicName,
      clinicId: p.id_clinica,
    });
    if (res && !res.error) return { ok: true, canal: "plantilla" };
  } catch (err) {
    console.warn("[Presupuestos] Plantilla bienvenida_portal_paciente no disponible:", err);
  }

  const res = await sendTextMessage(to, `${body}\n\n👉 ${url}`, clinic.phone_number_id);
  return { ok: Boolean(res && !res.error), canal: "texto" };
}
