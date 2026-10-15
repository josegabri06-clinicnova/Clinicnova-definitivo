import { NextRequest, NextResponse } from "next/server";
import { recordChatMessage, toggleChatTakeover, normalizeChatPhone } from "@/lib/chat-store";
import { sendOfficialBookingTemplate, sendOfficialManageTemplate } from "@/lib/whatsapp";
import { getClinicByPhoneOrId } from "@/lib/supabase";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { phone, type = "booking" } = body;

    if (!phone) {
      return NextResponse.json({ success: false, error: "Teléfono requerido" }, { status: 400 });
    }

    const cleanPhone = normalizeChatPhone(phone);
    const clinic = await getClinicByPhoneOrId();
    const targetPhoneId = clinic.phone_number_id || process.env.META_WA_PHONE_NUMBER_ID || "922866517583306";

    let result = null;
    let label = "";

    if (type === "booking") {
      const clinicSchedule = typeof clinic.horario_atencion === "string" && clinic.horario_atencion.trim()
        ? clinic.horario_atencion.trim()
        : "L-V 08:00-14:00 / 16:00-21:00";

      result = await sendOfficialBookingTemplate({
        to: cleanPhone,
        phoneNumberId: targetPhoneId,
        flowToken: `manual_book_${clinic.id_clinica}_${cleanPhone}`,
        clinicName: clinic.nombre_clinica || "Clínica ClinicNova",
        clinicSchedule,
      });
      label = "📋 Formulario Oficial de Reserva de Cita enviado";
    } else {
      result = await sendOfficialManageTemplate({
        to: cleanPhone,
        phoneNumberId: targetPhoneId,
        flowToken: `manual_manage_${clinic.id_clinica}_${cleanPhone}`,
      });
      label = "🔄 Formulario Oficial de Gestión de Cita enviado";
    }

    // Registrar en el chat como acción del bot
    const savedMsg = await recordChatMessage({
      phone: cleanPhone,
      sender: "bot",
      text: label,
      metadata: { flow_sent: type, meta_response: result },
    });

    // Reactivar el bot para que procese automáticamente las respuestas del Flow
    const takeoverStatus = await toggleChatTakeover(cleanPhone, false);

    return NextResponse.json({
      success: true,
      message: savedMsg,
      human_takeover: takeoverStatus.human_takeover,
    });
  } catch (error: any) {
    console.error("[Chat Send-Flow API] Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
