import { falloEntregaAdelanto } from "@/lib/slot-recovery";
import { NextRequest, NextResponse } from "next/server";
import { firmaMetaValida, exigirFirmaMeta, secretoIgual } from "@/lib/meta-signature";
import { markMessageAsRead, isSenderPhoneNumberDisabled } from "@/lib/whatsapp";
import { processIncomingMessage } from "@/lib/bot-engine";
import {
  getClientByPhoneNumberId,
  checkHumanTakeover,
  recordHumanAgentMessage,
  recordPatientMessage,
} from "@/lib/whatsapp-service";
import { recordChatMessage, toggleChatTakeover } from "@/lib/chat-store";
import { supabase } from "@/lib/supabase";

/**
 * GET: Handshake de verificación de Meta Developers
 */
export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  // Sin token configurado no se acepta la verificación (antes había uno por defecto en el código)
  const expectedVerifyToken = process.env.META_WA_VERIFY_TOKEN;

  if (mode === "subscribe" && secretoIgual(token, expectedVerifyToken)) {
    console.log("[Webhook WhatsApp] ✅ Verificación de Meta exitosa");
    return new Response(challenge, { status: 200 });
  }

  console.warn("[Webhook WhatsApp] ❌ Intento de verificación fallido (token incorrecto).");
  return new Response("Forbidden", { status: 403 });
}

/**
 * POST: Receptor de eventos, mensajes, WhatsApp Flows (nfm_reply) y Coexistencia
 */
export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    // Solo Meta puede enviar eventos: sin firma válida cualquiera podría hacerse pasar por un paciente
    const firmada = firmaMetaValida(rawBody, request.headers.get("x-hub-signature-256"));
    if (!firmada) {
      console.warn("[Webhook WhatsApp] ⚠️ Firma X-Hub-Signature-256 no válida o META_APP_SECRET sin configurar.");
      if (exigirFirmaMeta() || process.env.ACTIVAR_ADELANTOS === "true") {
        return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
      }
    }
    const payload = JSON.parse(rawBody || "{}") as any;

    let respuesta: Response = NextResponse.json({ status: "ignored_event" });
    for (const entry of payload.entry || []) {
      for (const change of entry.changes || []) {
        respuesta = await procesarCambio(change, firmada);
        if (!respuesta.ok) return respuesta;
      }
    }
    return respuesta;
  } catch (error) {
    console.error("[Webhook WhatsApp] Error en Webhook POST:", error);
    return NextResponse.json({ error: "Internal Error" }, { status: 500 });
  }
}

async function procesarCambio(change: any, firmada: boolean) {
  const { field, value } = change;
  // 1. Manejo de Actualizaciones de Estado de Plantillas de Meta (message_template_status_update)
  if (field === "message_template_status_update" && value) {
    const templateName = value.message_template_name;
    const event = value.event; // 'APPROVED', 'REJECTED', 'PAUSED', 'PENDING'

    console.log(`[Webhook WhatsApp] 📢 Template Status Update: '${templateName}' -> ${event}`);

    if (supabase && templateName) {
      await supabase
        .from("whatsapp_client_templates")
        .update({
          status: event,
          rejection_reason: value.reason || null,
          last_synced_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("meta_name", templateName);
    }

    return NextResponse.json({ status: "template_updated" }, { status: 200 });
  }

  // 2. Detección de Mensajes de la Recepcionista / Agente Humano desde WhatsApp Business App (SMB Echoes)
  if (value?.statuses?.length) {
    const fallos = value.statuses.filter((s: any) => s.status === "failed" && typeof s.id === "string");
    if (fallos.length && firmada) {
      const clinica = await getClientByPhoneNumberId(value.metadata?.phone_number_id);
      if (clinica) await Promise.all(fallos.map((s: any) => falloEntregaAdelanto(clinica.id_clinica, s.id)));
    }
    if (!value.messages?.length) return NextResponse.json({ status: "status_update" });
  }

  const messages = value?.messages;

  if (!messages || messages.length === 0) {
    return NextResponse.json({ status: "ignored_event" }, { status: 200 });
  }

  const phoneNumberId = value?.metadata?.phone_number_id;

  if (!phoneNumberId) {
    console.log("[Webhook WhatsApp] 🛑 Evento sin phone_number_id en metadata. Ignorado.");
    return NextResponse.json({ status: "ignored_missing_phone_id" }, { status: 200 });
  }

  if (typeof isSenderPhoneNumberDisabled === "function" && isSenderPhoneNumberDisabled(phoneNumberId)) {
    console.log(
      `[Webhook WhatsApp] 🛑 Mensaje ignorado: Phone ID ${phoneNumberId} está en lista de números con automatización parada.`
    );
    return NextResponse.json(
      { status: "ignored_disabled_phone_number", phone_number_id: phoneNumberId },
      { status: 200 }
    );
  }

  // Condición de seguridad multi-inquilino:
  // Solo procesar y responder si el phone_number_id pertenece a una clínica dental activa y con automatización habilitada en ClinicNova
  const client = await getClientByPhoneNumberId(phoneNumberId);

  if (!client || !client.id_clinica) {
    console.log(
      `[Webhook WhatsApp] 🛑 Mensaje ignorado para Phone ID ${phoneNumberId} (no pertenece a ninguna clínica dental registrada y activa en ClinicNova)`
    );
    return NextResponse.json(
      { status: "ignored_unregistered_clinic", phone_number_id: phoneNumberId },
      { status: 200 }
    );
  }

  if (client.automation_enabled === false || client.whatsapp_connection_status === "disconnected") {
    console.log(
      `[Webhook WhatsApp] 🛑 Automatización pausada o desconectada para Clínica #${client.id_clinica} (${client.nombre_clinica}, Phone ID ${phoneNumberId}). Mensaje ignorado sin marcar como leído.`
    );
    return NextResponse.json(
      { status: "ignored_clinic_automation_disabled", client_id: client.id_clinica },
      { status: 200 }
    );
  }

  const clientId = client.id_clinica;

  // Meta puede agrupar varias respuestas en un único POST.
  let respuesta: Response = NextResponse.json({ status: "ignored_event" });
  for (const message of messages) {
    const contact = value.contacts?.find((c: any) => c.wa_id === message.from);
    respuesta = await procesarMensaje(message, contact?.profile?.name || "Paciente", phoneNumberId, clientId, firmada);
    if (!respuesta.ok) return respuesta;
  }
  return respuesta;
}

async function procesarMensaje(message: any, patientName: string, phoneNumberId: string, clientId: number, firmada: boolean) {
  const from = message.from;
  const messageId = message.id;
  const payload = message.interactive?.button_reply?.id || message.button?.payload || "";
  if (/^rec_/i.test(payload) && !firmada) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  // 3. Comprobar si la conversación está en Takeover Humano (Coexistencia)
  const isTakeoverActive = await checkHumanTakeover(clientId, from);

  // Marcar como leído
  if (messageId) {
    await markMessageAsRead(messageId, phoneNumberId);
  }

  let text: string | undefined;
  let buttonId: string | undefined;
  let nfmReplyJson: string | undefined;

  if (message.type === "text") {
    text = message.text?.body;
  } else if (message.type === "interactive") {
    const interactive = message.interactive;
    if (interactive?.type === "button_reply") {
      buttonId = interactive.button_reply?.id;
      text = interactive.button_reply?.title || text;
    } else if (interactive?.type === "list_reply") {
      buttonId = interactive.list_reply?.id;
      text = interactive.list_reply?.title || text;
    } else if (interactive?.type === "nfm_reply") {
      // Respuesta nativa del WhatsApp Flow (Agendar cita Dentok / modificar_cita_dentok)
      nfmReplyJson = interactive.nfm_reply?.response_json;
      console.log("[Webhook WhatsApp] 📝 Formulario Flow completado:", nfmReplyJson);
    }
  } else if (message.type === "button") {
    buttonId = (message as any).button?.payload || (message as any).button?.text;
    text = (message as any).button?.text || text;
  }

  // Registrar mensaje del paciente en el sistema de chat y actualizar conversación
  const patientMsgText =
    text ||
    (nfmReplyJson
      ? "📝 [Formulario Flow completado]"
      : buttonId
      ? `🔘 [Botón pulsado: ${buttonId}]`
      : "Mensaje multimedia");

  try {
    await recordChatMessage({
      phone: from,
      sender: "patient",
      text: patientMsgText,
      metadata: { messageId, buttonId, hasFlowJson: !!nfmReplyJson },
    });
    await recordPatientMessage(clientId, phoneNumberId, from);
  } catch (chatRecErr) {
    console.warn("[Webhook WhatsApp] Error registrando mensaje en chat-store:", chatRecErr);
  }

  // 4. Comprobar si el mensaje expresa intención explícita de agendar, modificar o cancelar cita, o interacción interactiva con Flows
  const normalizedIncoming = (text || "").toLowerCase().trim();
  const isAppointmentBookingIntent =
    /(reserv|agend|coger|pedir|quiero|necesito|solicitar|darme|sacar|horario|hueco|disponib).*(cita|hora|consulta|turno|dentista|visita)/i.test(normalizedIncoming) ||
    /(quiero|necesito|puedo|para).*(coger|pedir|reservar|agendar).*(cita)?/i.test(normalizedIncoming) ||
    /^(cita|pedir cita|coger cita|reservar|agendar|quiero una cita|quiero coger una cita|quiero cita|nueva cita|consulta)$/i.test(normalizedIncoming);

  const isAppointmentManageIntent =
    /(cambi|modif|mover|anul|cancel|pospon|reagend|reprogram).*(cita)?/i.test(normalizedIncoming);

  const isInteractiveFlowAction = Boolean(buttonId) || Boolean(nfmReplyJson);

  const shouldAutoResumeBot = isAppointmentBookingIntent || isAppointmentManageIntent || isInteractiveFlowAction;

  // Si el takeover humano está activo:
  // Si el paciente pide una cita o interactúa con un Flow, reactivamos automáticamente el bot para no perder la conversión
  if (isTakeoverActive) {
    if (shouldAutoResumeBot) {
      console.log(`[Webhook WhatsApp] ⚡ Intención de cita detectada ("${text}") durante Modo Humano. Desactivando modo humano y reactivando bot automáticamente para ${from}.`);
      try {
        await toggleChatTakeover(from, false, 60, clientId);
      } catch (tErr) {
        console.warn("[Webhook WhatsApp] Error al reactivar bot automáticamente:", tErr);
      }
    } else {
      console.log(`[Webhook WhatsApp] ⏸️ Bot silenciado: Recepcionista atendiendo manualmente a ${from}.`);
      return NextResponse.json({ status: "human_takeover_active" }, { status: 200 });
    }
  }

  // Procesar de forma obligatoria y síncrona en el contexto Serverless
  try {
    await processIncomingMessage({
      from,
      patientName,
      text,
      buttonId,
      nfmReplyJson,
      phoneNumberId,
      messageType: message.type,
    });
  } catch (err) {
    console.error("[Webhook WhatsApp] ❌ Error procesando mensaje:", err);
  }

  return NextResponse.json({ status: "received" }, { status: 200 });
}
