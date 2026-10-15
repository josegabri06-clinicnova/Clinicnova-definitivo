/**
 * Cliente para la Meta WhatsApp Cloud API (Graph API v21.0)
 * Soporta Textos, Mensajes Interactivos, Listas y Plantillas (Templates)
 */

const GRAPH_API_URL = "https://graph.facebook.com/v21.0";

function getMetaConfig() {
  const token = process.env.META_WA_ACCESS_TOKEN;
  const phoneNumberId = process.env.META_WA_PHONE_NUMBER_ID;

  if (!token || !phoneNumberId) {
    console.warn(
      "[WhatsApp API] Faltan variables META_WA_ACCESS_TOKEN o META_WA_PHONE_NUMBER_ID."
    );
  }

  return { token, phoneNumberId };
}

/**
 * Envía una plantilla oficial aprobada en Meta (Template)
 * Por ejemplo: "coger_cita_dentok2" en idioma "en"
 */
export async function sendTemplateMessage({
  to,
  templateName = "coger_cita_dentok2",
  languageCode = "en",
  components = [],
  phoneNumberId,
}: {
  to: string;
  templateName?: string;
  languageCode?: string;
  components?: any[];
  phoneNumberId?: string;
}) {
  const { token, phoneNumberId: defaultPhoneId } = getMetaConfig();
  const targetPhoneId = phoneNumberId || defaultPhoneId;
  if (!token || !targetPhoneId) return null;

  const payload: any = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "template",
    template: {
      name: templateName,
      language: { code: languageCode },
    },
  };

  if (components && components.length > 0) {
    payload.template.components = components;
  }

  try {
    const response = await fetch(`${GRAPH_API_URL}/${targetPhoneId}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    return data;
  } catch (error) {
    console.error("[WhatsApp API] Error de red enviando Template:", error);
    return null;
  }
}

/**
 * Envía la plantilla oficial aprobada en Meta para Agendar Cita (coger_cita_dentok2)
 * Incluye el botón nativo de Flow oficial (flow_id: 907815084924286)
 */
export async function sendOfficialBookingTemplate({
  to,
  phoneNumberId,
  flowToken,
  clinicName = "Clínica ClinicNova",
  clinicSchedule = "L-V 08:00-14:00 / 16:00-21:00",
}: {
  to: string;
  phoneNumberId?: string;
  flowToken?: string;
  clinicName?: string;
  clinicSchedule?: string;
}) {
  const components: any[] = [];

  const safeName = typeof clinicName === "string" && clinicName.trim()
    ? clinicName.trim()
    : "Clínica ClinicNova";
  const safeSchedule = typeof clinicSchedule === "string" && clinicSchedule.trim()
    ? clinicSchedule.trim()
    : "L-V 08:00-14:00 / 16:00-21:00";

  components.push({
    type: "body",
    parameters: [
      { type: "text", text: safeName },
      { type: "text", text: safeSchedule },
    ],
  });

  components.push({
    type: "button",
    sub_type: "flow",
    index: "0",
    parameters: [
      {
        type: "action",
        action: {
          flow_token: flowToken || `book_dentok_${to}`,
        },
      },
    ],
  });

  return sendTemplateMessage({
    to,
    templateName: "coger_cita_dentok2",
    languageCode: "en",
    phoneNumberId,
    components,
  });
}

/**
 * Envía la plantilla oficial aprobada en Meta para Gestionar Cita (modificar_cita_dentok_solcitud)
 * Incluye el botón nativo de Flow oficial (flow_id: 1479757553782418)
 */
export async function sendOfficialManageTemplate({
  to,
  phoneNumberId,
  flowToken,
}: {
  to: string;
  phoneNumberId?: string;
  flowToken?: string;
}) {
  return sendTemplateMessage({
    to,
    templateName: "modificar_cita_dentok_solcitud",
    languageCode: "en",
    phoneNumberId,
    components: [
      {
        type: "button",
        sub_type: "flow",
        index: "0",
        parameters: [
          {
            type: "action",
            action: {
              flow_token: flowToken || `manage_dentok_${to}`,
            },
          },
        ],
      },
    ],
  });
}

/**
 * Envía la plantilla oficial de confirmación de cita (confirmacion_cita)
 */
export async function sendOfficialConfirmationTemplate({
  to,
  patientName,
  clinicName,
  date,
  time,
  service,
  phoneNumberId,
}: {
  to: string;
  patientName: string;
  clinicName: string;
  date: string;
  time: string;
  service: string;
  phoneNumberId?: string;
}) {
  return sendTemplateMessage({
    to,
    templateName: "confirmacion_cita",
    languageCode: "es",
    phoneNumberId,
    components: [
      {
        type: "body",
        parameters: [
          { type: "text", text: patientName },
          { type: "text", text: clinicName },
          { type: "text", text: date },
          { type: "text", text: time },
          { type: "text", text: service },
        ],
      },
    ],
  });
}

/**
 * Envía la plantilla oficial de modificación de cita (modificacion_cita)
 */
export async function sendOfficialModificationTemplate({
  to,
  patientName,
  clinicName,
  date,
  time,
  service,
  phoneNumberId,
}: {
  to: string;
  patientName: string;
  clinicName: string;
  date: string;
  time: string;
  service: string;
  phoneNumberId?: string;
}) {
  return sendTemplateMessage({
    to,
    templateName: "modificacion_cita",
    languageCode: "es",
    phoneNumberId,
    components: [
      {
        type: "body",
        parameters: [
          { type: "text", text: patientName },
          { type: "text", text: clinicName },
          { type: "text", text: date },
          { type: "text", text: time },
          { type: "text", text: service },
        ],
      },
    ],
  });
}

/**
 * Envía la plantilla oficial de cancelación de cita (cancelacion_cita)
 */
export async function sendOfficialCancellationTemplate({
  to,
  patientName,
  date,
  time,
  clinicName,
  phoneNumberId,
}: {
  to: string;
  patientName: string;
  date: string;
  time: string;
  clinicName: string;
  phoneNumberId?: string;
}) {
  return sendTemplateMessage({
    to,
    templateName: "cancelacion_cita",
    languageCode: "es",
    phoneNumberId,
    components: [
      {
        type: "body",
        parameters: [
          { type: "text", text: patientName },
          { type: "text", text: date },
          { type: "text", text: time },
          { type: "text", text: clinicName },
        ],
      },
    ],
  });
}

/**
 * Envía la plantilla oficial de confirmación 48h (confirmacion_cita_48h)
 * con variables para Paciente, Clínica, Fecha, Hora y Doctor
 */
export async function sendOfficialConfirmation48hTemplate({
  to,
  patientName,
  clinicName,
  date,
  time,
  doctor,
  phoneNumberId,
}: {
  to: string;
  patientName: string;
  clinicName: string;
  date: string;
  time: string;
  doctor: string;
  phoneNumberId?: string;
}) {
  return sendTemplateMessage({
    to,
    templateName: "confirmacion_cita_48h",
    languageCode: "es",
    phoneNumberId,
    components: [
      {
        type: "body",
        parameters: [
          { type: "text", text: patientName },
          { type: "text", text: clinicName },
          { type: "text", text: date },
          { type: "text", text: time },
          { type: "text", text: doctor },
        ],
      },
    ],
  });
}

/**
 * Envía la plantilla oficial de recordatorio 24h (recordatorio_cita_24h)
 * con variables para Paciente, Clínica, Fecha, Hora, Doctor y Ubicación
 */
export async function sendOfficialReminder24hTemplate({
  to,
  patientName,
  clinicName,
  date,
  time,
  doctor,
  phoneNumberId,
}: {
  to: string;
  patientName: string;
  clinicName: string;
  date: string;
  time: string;
  doctor: string;
  phoneNumberId?: string;
}) {
  return sendTemplateMessage({
    to,
    templateName: "recordatorio_cita_24h",
    languageCode: "es",
    phoneNumberId,
    components: [
      {
        type: "body",
        parameters: [
          { type: "text", text: patientName },
          { type: "text", text: clinicName },
          { type: "text", text: date },
          { type: "text", text: time },
          { type: "text", text: doctor },
        ],
      },
    ],
  });
}

/**
 * Envía la plantilla oficial aprobada en Meta para solicitud de Reseña en Google (resena_google_post_visita)
 * Variables en Body: {{1}} = Paciente, {{2}} = Clínica
 * Botón URL: "Dejar mi reseña"
 */
export async function sendOfficialReviewTemplate({
  to,
  patientName,
  clinicName,
  phoneNumberId,
}: {
  to: string;
  patientName: string;
  clinicName: string;
  phoneNumberId?: string;
}) {
  return sendTemplateMessage({
    to,
    templateName: "resena_google_post_visita",
    languageCode: "es",
    phoneNumberId,
    components: [
      {
        type: "body",
        parameters: [
          { type: "text", text: patientName },
          { type: "text", text: clinicName },
        ],
      },
    ],
  });
}

/**
 * Envía la plantilla oficial aprobada en Meta para Oferta de Adelanto de Cita (adelanto_cita_prioritaria)
 * 7 Variables:
 * {{1}} = Paciente, {{2}} = Clínica, {{3}} = Doctor,
 * {{4}} = Nueva Fecha, {{5}} = Nueva Hora,
 * {{6}} = Fecha Original, {{7}} = Hora Original
 */
export async function sendOfficialSlotRecoveryTemplate({
  to,
  patientName,
  clinicName,
  doctorName,
  newDate,
  newTime,
  origDate,
  origTime,
  phoneNumberId,
}: {
  to: string;
  patientName: string;
  clinicName: string;
  doctorName: string;
  newDate: string;
  newTime: string;
  origDate: string;
  origTime: string;
  phoneNumberId?: string;
}) {
  return sendTemplateMessage({
    to,
    templateName: "adelanto_cita_prioritaria",
    languageCode: "es",
    phoneNumberId,
    components: [
      {
        type: "body",
        parameters: [
          { type: "text", text: patientName },
          { type: "text", text: clinicName },
          { type: "text", text: doctorName },
          { type: "text", text: newDate },
          { type: "text", text: newTime },
          { type: "text", text: origDate },
          { type: "text", text: origTime },
        ],
      },
    ],
  });
}

/**
 * Envía un mensaje de texto simple por WhatsApp
 */
export async function sendTextMessage(to: string, text: string, phoneNumberId?: string, sender: "bot" | "human_agent" = "bot") {
  const { token, phoneNumberId: defaultPhoneId } = getMetaConfig();
  const targetPhoneId = phoneNumberId || defaultPhoneId;
  if (!token || !targetPhoneId) return null;

  try {
    const response = await fetch(`${GRAPH_API_URL}/${targetPhoneId}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "text",
        text: { preview_url: false, body: text },
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      console.error("[WhatsApp API] Error enviando texto:", data);
    }

    // Auto-registrar en el live chat inbox
    try {
      const { recordChatMessage } = await import("./chat-store");
      await recordChatMessage({
        phone: to,
        sender,
        text,
        metadata: { targetPhoneId, messageId: data?.messages?.[0]?.id },
      });
    } catch (logErr) {
      // Ignorar error de log
    }

    return data;
  } catch (error) {
    console.error("[WhatsApp API] Error de red enviando texto:", error);
    return null;
  }
}

/**
 * Envía un mensaje con botones de respuesta rápida (Hasta 3 botones)
 */
export async function sendInteractiveButtons(
  to: string,
  bodyText: string,
  buttons: Array<{ id: string; title: string }>,
  headerText?: string,
  footerText?: string,
  phoneNumberId?: string
) {
  const { token, phoneNumberId: defaultPhoneId } = getMetaConfig();
  const targetPhoneId = phoneNumberId || defaultPhoneId;
  if (!token || !targetPhoneId) return null;

  const payload: any = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: bodyText },
      action: {
        buttons: buttons.slice(0, 3).map((btn) => ({
          type: "reply",
          reply: {
            id: btn.id,
            title: btn.title.slice(0, 20),
          },
        })),
      },
    },
  };

  if (headerText) {
    payload.interactive.header = { type: "text", text: headerText };
  }
  if (footerText) {
    payload.interactive.footer = { text: footerText };
  }

  try {
    const response = await fetch(`${GRAPH_API_URL}/${targetPhoneId}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    if (!response.ok) {
      console.error("[WhatsApp API] Error enviando botones interactivos:", data);
    }

    // Auto-registrar en el live chat inbox
    try {
      const { recordChatMessage } = await import("./chat-store");
      const btnSummary = buttons.map((b) => `[${b.title}]`).join(" ");
      await recordChatMessage({
        phone: to,
        sender: "bot",
        text: `${bodyText}\n${btnSummary}`,
        metadata: { targetPhoneId, buttons },
      });
    } catch (logErr) {
      // Ignorar error de log
    }

    return data;
  } catch (error) {
    console.error("[WhatsApp API] Error de red enviando botones:", error);
    return null;
  }
}

/**
 * Envía una lista desplegable interactiva (Hasta 10 opciones)
 */
export async function sendInteractiveList(
  to: string,
  bodyText: string,
  buttonLabel: string,
  sections: Array<{
    title: string;
    rows: Array<{ id: string; title: string; description?: string }>;
  }>,
  headerText?: string,
  footerText?: string,
  phoneNumberId?: string
) {
  const { token, phoneNumberId: defaultPhoneId } = getMetaConfig();
  const targetPhoneId = phoneNumberId || defaultPhoneId;
  if (!token || !targetPhoneId) return null;

  const payload: any = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: bodyText },
      action: {
        button: buttonLabel.slice(0, 20),
        sections: sections.map((sec) => ({
          title: sec.title.slice(0, 24),
          rows: sec.rows.slice(0, 10).map((r) => ({
            id: r.id,
            title: r.title.slice(0, 24),
            description: r.description ? r.description.slice(0, 72) : undefined,
          })),
        })),
      },
    },
  };

  if (headerText) {
    payload.interactive.header = { type: "text", text: headerText };
  }
  if (footerText) {
    payload.interactive.footer = { text: footerText };
  }

  try {
    const response = await fetch(`${GRAPH_API_URL}/${targetPhoneId}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    if (!response.ok) {
      console.error("[WhatsApp API] Error enviando lista interactiva:", data);
    }
    return data;
  } catch (error) {
    console.error("[WhatsApp API] Error de red enviando lista:", error);
    return null;
  }
}

/**
 * Marca un mensaje como leído (Doble check azul en WhatsApp)
 */
export async function markMessageAsRead(messageId: string, phoneNumberId?: string) {
  const { token, phoneNumberId: defaultPhoneId } = getMetaConfig();
  const targetPhoneId = phoneNumberId || defaultPhoneId;
  if (!token || !targetPhoneId) return;

  try {
    await fetch(`${GRAPH_API_URL}/${targetPhoneId}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        status: "read",
        message_id: messageId,
      }),
    });
  } catch {
    // Silencioso
  }
}

/**
 * Envía un mensaje interactivo directo de tipo WhatsApp Flow (sin necesidad de plantillas previas)
 */
export async function sendInteractiveFlowMessage({
  to,
  flowId,
  flowCta = "Agendar cita",
  screen = "AGENDAR_CITA",
  flowToken,
  bodyText,
  headerText,
  footerText,
  data = {},
  phoneNumberId,
}: {
  to: string;
  flowId: string;
  flowCta?: string;
  screen?: string;
  flowToken: string;
  bodyText: string;
  headerText?: string;
  footerText?: string;
  data?: Record<string, any>;
  phoneNumberId?: string;
}) {
  const { token, phoneNumberId: defaultPhoneId } = getMetaConfig();
  const targetPhoneId = phoneNumberId || defaultPhoneId;
  if (!token || !targetPhoneId) return null;

  const payload: any = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "interactive",
    interactive: {
      type: "flow",
      body: { text: bodyText },
      action: {
        name: "flow",
        parameters: {
          flow_message_version: "3",
          flow_token: flowToken,
          flow_id: flowId,
          flow_cta: flowCta,
          flow_action: "navigate",
          flow_action_payload: {
            screen,
            ...(data && Object.keys(data).length > 0 ? { data } : {}),
          },
        },
      },
    },
  };

  if (headerText) {
    payload.interactive.header = { type: "text", text: headerText };
  }
  if (footerText) {
    payload.interactive.footer = { text: footerText };
  }

  try {
    const response = await fetch(`${GRAPH_API_URL}/${targetPhoneId}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const resData = await response.json();
    if (!response.ok) {
      console.error("[WhatsApp API] Error enviando WhatsApp Flow Message:", resData);
    }
    return resData;
  } catch (error) {
    console.error("[WhatsApp API] Error de red enviando Flow:", error);
    return null;
  }
}
