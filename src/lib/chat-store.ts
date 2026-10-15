import { supabase } from "./supabase";

export interface ChatMessage {
  id: string;
  phone: string;
  sender: "patient" | "bot" | "human_agent";
  text: string;
  created_at: string;
  metadata?: any;
}

export interface ChatConversation {
  id: string;
  phone: string;
  patient_name: string;
  last_message: string;
  last_sender: "patient" | "bot" | "human_agent";
  last_message_at: string;
  human_takeover: boolean;
  human_takeover_until: string | null;
  unread_count: number;
  next_appointment?: {
    id_cita: number;
    fecha: string;
    hora: string;
    motivo: string;
    doctor: string;
    estado: string;
  } | null;
}

// Memoria compartida serverless en caso de que la tabla aún no exista en Supabase
const memoryMessages: ChatMessage[] = [
  {
    id: "demo-msg-1",
    phone: "34611223344",
    sender: "patient",
    text: "Hola, ¿tenéis hueco para una limpieza o revisión esta semana?",
    created_at: new Date(Date.now() - 3600000 * 2).toISOString(),
  },
  {
    id: "demo-msg-2",
    phone: "34611223344",
    sender: "bot",
    text: "¡Hola! 👋 Claro que sí. Tenemos disponibilidad este jueves a las 11:30h con el Dr. Jose o el viernes a las 16:00h. ¿Te viene bien alguno de estos horarios?",
    created_at: new Date(Date.now() - 3600000 * 2 + 60000).toISOString(),
  },
  {
    id: "demo-msg-3",
    phone: "34611223344",
    sender: "patient",
    text: "El viernes a las 16:00h perfecto",
    created_at: new Date(Date.now() - 3600000 * 1).toISOString(),
  },
];

/**
 * Normaliza número de teléfono para indexación consistente
 */
export function normalizeChatPhone(phone: string): string {
  if (!phone) return "";
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 9 && (digits.startsWith("6") || digits.startsWith("7"))) {
    digits = `34${digits}`;
  }
  return digits;
}

/**
 * Registra un mensaje en el almacén de chat
 */
export async function recordChatMessage({
  phone,
  sender,
  text,
  metadata,
}: {
  phone: string;
  sender: "patient" | "bot" | "human_agent";
  text: string;
  metadata?: any;
}): Promise<ChatMessage> {
  const cleanPhone = normalizeChatPhone(phone);
  const newMsg: ChatMessage = {
    id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    phone: cleanPhone,
    sender,
    text: text.trim(),
    created_at: new Date().toISOString(),
    metadata,
  };

  // Guardar en memoria
  memoryMessages.push(newMsg);

  // Intentar persistir en Supabase si la tabla existe
  try {
    if (supabase) {
      await supabase.from("whatsapp_chat_messages").insert({
        phone: cleanPhone,
        sender,
        text: newMsg.text,
        metadata: metadata || null,
        created_at: newMsg.created_at,
      });

      // Actualizar tabla de conversaciones
      await supabase
        .from("whatsapp_conversations")
        .upsert(
          {
            client_id: 1,
            phone_number_id: process.env.META_WA_PHONE_NUMBER_ID || "922866517583306",
            customer_phone: cleanPhone,
            last_sender: sender,
            last_message_at: newMsg.created_at,
            updated_at: newMsg.created_at,
          },
          { onConflict: "client_id,customer_phone" }
        );
    }
  } catch (err) {
    // Graceful fallback to memory store
    console.warn("[ChatStore] Persistencia opcional en tabla omitida:", err);
  }

  return newMsg;
}

/**
 * Obtiene el historial de mensajes para un teléfono
 */
export async function getChatMessagesForPhone(phone: string): Promise<ChatMessage[]> {
  const cleanPhone = normalizeChatPhone(phone);

  // Intentar cargar de Supabase
  try {
    if (supabase) {
      const { data, error } = await supabase
        .from("whatsapp_chat_messages")
        .select("*")
        .eq("phone", cleanPhone)
        .order("created_at", { ascending: true })
        .limit(100);

      if (!error && data && data.length > 0) {
        return data as ChatMessage[];
      }
    }
  } catch (e) {
    // Continuar con memoria
  }

  // Filtrar de memoria
  const filtered = memoryMessages
    .filter((m) => normalizeChatPhone(m.phone) === cleanPhone)
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  return filtered;
}

/**
 * Obtiene la lista de conversaciones activas con metadata del paciente y citas
 */
export async function getConversationsList(): Promise<ChatConversation[]> {
  const convMap = new Map<string, ChatConversation>();

  // 1. Obtener pacientes de citas_generadas_v2 para enriquecer con citas recientes
  const phonesWithAppointments = new Map<string, any>();
  try {
    if (supabase) {
      const { data: citas } = await supabase
        .from("citas_generadas_v2")
        .select("id_cita, fecha, nombre_cliente, telefono, motivo, estado, id_trabajador")
        .order("fecha", { ascending: false })
        .limit(150);

      if (citas) {
        for (const c of citas) {
          if (!c.telefono) continue;
          const clean = normalizeChatPhone(c.telefono);
          if (!phonesWithAppointments.has(clean)) {
            let fechaStr = c.fecha || "";
            let horaStr = "10:00";
            if (fechaStr.includes("T")) {
              const [d, t] = fechaStr.split("T");
              fechaStr = d;
              horaStr = t.slice(0, 5);
            }
            phonesWithAppointments.set(clean, {
              id_cita: c.id_cita,
              fecha: fechaStr,
              hora: horaStr,
              motivo: c.motivo || "Consulta General",
              doctor: c.id_trabajador === 2 ? "Dr. Manuel" : "Dr. Jose",
              estado: c.estado || "Pendiente",
              nombre: c.nombre_cliente || "Paciente",
            });
          }
        }
      }
    }
  } catch (err) {
    console.warn("[ChatStore] Error cargando citas para conversaciones:", err);
  }

  // 2. Cargar de whatsapp_conversations si existe
  try {
    if (supabase) {
      const { data: dbConvs } = await supabase
        .from("whatsapp_conversations")
        .select("*")
        .order("last_message_at", { ascending: false })
        .limit(50);

      if (dbConvs && dbConvs.length > 0) {
        for (const row of dbConvs) {
          const clean = normalizeChatPhone(row.customer_phone);
          const appt = phonesWithAppointments.get(clean);

          convMap.set(clean, {
            id: String(row.id || clean),
            phone: clean,
            patient_name: appt?.nombre || `Paciente +${clean}`,
            last_message: row.last_sender === "bot" ? "🤖 Bot respondió" : "Mensaje de WhatsApp",
            last_sender: (row.last_sender as any) || "patient",
            last_message_at: row.last_message_at || row.updated_at || new Date().toISOString(),
            human_takeover: Boolean(row.human_takeover),
            human_takeover_until: row.human_takeover_until || null,
            unread_count: row.last_sender === "patient" ? 1 : 0,
            next_appointment: appt || null,
          });
        }
      }
    }
  } catch (err) {
    console.warn("[ChatStore] Error leyendo whatsapp_conversations:", err);
  }

  // 3. Complementar con mensajes en memoria
  for (const msg of memoryMessages) {
    const clean = normalizeChatPhone(msg.phone);
    const appt = phonesWithAppointments.get(clean);
    const existing = convMap.get(clean);

    if (!existing) {
      convMap.set(clean, {
        id: `conv-${clean}`,
        phone: clean,
        patient_name: appt?.nombre || `Paciente +${clean}`,
        last_message: msg.text,
        last_sender: msg.sender,
        last_message_at: msg.created_at,
        human_takeover: false,
        human_takeover_until: null,
        unread_count: msg.sender === "patient" ? 1 : 0,
        next_appointment: appt || null,
      });
    } else {
      if (new Date(msg.created_at) > new Date(existing.last_message_at)) {
        existing.last_message = msg.text;
        existing.last_sender = msg.sender;
        existing.last_message_at = msg.created_at;
      }
    }
  }

  // 4. Si la lista está vacía, generar conversaciones de muestra de pacientes reales con citas
  if (convMap.size === 0) {
    for (const [phone, appt] of phonesWithAppointments.entries()) {
      if (convMap.size >= 8) break;
      convMap.set(phone, {
        id: `conv-${phone}`,
        phone,
        patient_name: appt.nombre,
        last_message: `Cita programada: ${appt.motivo} (${appt.fecha})`,
        last_sender: "bot",
        last_message_at: new Date(Date.now() - convMap.size * 3600000 * 3).toISOString(),
        human_takeover: false,
        human_takeover_until: null,
        unread_count: 0,
        next_appointment: appt,
      });
    }
  }

  return Array.from(convMap.values()).sort(
    (a, b) => new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime()
  );
}

/**
 * Modifica el estado de Takeover Humano
 */
export async function toggleChatTakeover(
  phone: string,
  active: boolean,
  pauseMinutes: number = 60
): Promise<{ success: boolean; human_takeover: boolean; takeover_until: string | null }> {
  const cleanPhone = normalizeChatPhone(phone);
  const takeoverUntil = active
    ? new Date(Date.now() + pauseMinutes * 60 * 1000).toISOString()
    : null;

  try {
    if (supabase) {
      await supabase
        .from("whatsapp_conversations")
        .upsert(
          {
            client_id: 1,
            phone_number_id: process.env.META_WA_PHONE_NUMBER_ID || "922866517583306",
            customer_phone: cleanPhone,
            human_takeover: active,
            human_takeover_until: takeoverUntil,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "client_id,customer_phone" }
        );
    }
  } catch (err) {
    console.warn("[ChatStore] Error actualizando takeover en DB:", err);
  }

  return {
    success: true,
    human_takeover: active,
    takeover_until: takeoverUntil,
  };
}
