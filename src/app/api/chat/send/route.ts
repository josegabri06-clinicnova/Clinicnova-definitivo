import { NextRequest, NextResponse } from "next/server";
import { recordChatMessage, toggleChatTakeover, normalizeChatPhone } from "@/lib/chat-store";
import { sendTextMessage } from "@/lib/whatsapp";
import { supabase, buscarClinica, getPhoneVariants } from "@/lib/supabase";
import { requireClinicUser, authErrorResponse, AuthError } from "@/lib/server-auth";

export async function POST(request: NextRequest) {
  try {
    // Solo usuarios de la clínica con sesión iniciada (antes cualquiera podía enviar WhatsApp desde vuestro número)
    const user = await requireClinicUser(request);
    const body = await request.json();
    const { phone, text, pauseBotMinutes = 60 } = body;

    if (!phone || !text || !text.trim()) {
      return NextResponse.json(
        { success: false, error: "Teléfono y texto del mensaje son obligatorios" },
        { status: 400 }
      );
    }

    const cleanPhone = normalizeChatPhone(phone);
    if (String(text).length > 4096) {
      return NextResponse.json({ success: false, error: "El mensaje es demasiado largo." }, { status: 400 });
    }

    // Solo se puede escribir a pacientes de la propia clínica y desde el número de WhatsApp de la clínica
    // (antes se podía escribir a cualquier número desde el número por defecto).
    const variantes = getPhoneVariants(cleanPhone);
    const [{ data: paciente }, { data: conversacion }, clinica] = await Promise.all([
      supabase.from("clientes").select("id_cliente").eq("id_clinica", user.clinicId).in("telefono", variantes).limit(1),
      supabase.from("whatsapp_conversations").select("customer_phone").eq("client_id", user.clinicId).in("customer_phone", variantes).limit(1),
      buscarClinica(user.clinicId),
    ]);
    if (!paciente?.length && !conversacion?.length) {
      return NextResponse.json({ success: false, error: "Este teléfono no es de un paciente de tu clínica." }, { status: 403 });
    }

    // 1. Enviar mensaje por Meta WhatsApp Cloud API
    let metaResult = null;
    try {
      metaResult = await sendTextMessage(cleanPhone, text.trim(), clinica?.phone_number_id || undefined);
    } catch (sendErr) {
      console.error("[Chat Send API] Error enviando mensaje por WhatsApp:", sendErr);
    }

    // 2. Registrar el mensaje en el historial del chat
    const savedMsg = await recordChatMessage({
      phone: cleanPhone,
      sender: "human_agent",
      text: text.trim(),
      metadata: { meta_response: metaResult, clientId: user.clinicId, targetPhoneId: clinica?.phone_number_id },
    });

    // 3. Activar Takeover Humano automáticamente para no pisar la conversación con el bot
    const takeoverStatus = await toggleChatTakeover(cleanPhone, true, pauseBotMinutes);

    return NextResponse.json({
      success: true,
      message: savedMsg,
      metaResult,
      human_takeover: takeoverStatus.human_takeover,
      takeover_until: takeoverStatus.takeover_until,
    });
  } catch (error: any) {
    if (error instanceof AuthError) return authErrorResponse(error);
    console.error("[Chat Send API] Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
