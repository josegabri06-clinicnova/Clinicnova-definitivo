import { NextRequest, NextResponse } from "next/server";
import { requireClinicUser, authErrorResponse, AuthError, type ClinicUser } from "@/lib/server-auth";
import { writeAudit } from "@/lib/audit";
import {
  MASTER_TEMPLATES,
  getClientWhatsAppConfig,
  getWabaTemplates,
  createMetaTemplate,
} from "@/lib/whatsapp-service";

/**
 * /api/whatsapp/plantillas
 * GET  → estado en Meta de cada plantilla que usa ClinicNova (aprobada, en revisión, rechazada o falta).
 * POST → crea en la cuenta de WhatsApp Business (WABA) de la clínica las plantillas que faltan,
 *        usando la Graph API de Meta con el token del servidor. Body opcional: { nombres: string[] }.
 * Solo para la dirección de la clínica o superadmin.
 */

const DESCRIPCIONES: Record<string, string> = {
  confirmacion_cita: "Cita reservada",
  cancelacion_cita: "Cita cancelada",
  modificacion_cita: "Cita cambiada de fecha",
  recordatorio_cita_24h: "Recordatorio del día antes (sin botones)",
  recordatorio_24h_confirmar: "Recordatorio del día antes con botón de confirmar",
  confirmacion_cita_48h: "Confirmación de cita (versión antigua, de respaldo)",
  solicitud_confirmacion_cita: "Pedir confirmación de una cita pendiente",
  coger_cita_dentok2: "Bienvenida y reservar cita",
  adelanto_cita_prioritaria: "Oferta para adelantar cita (anti-huecos)",
  modificar_cita_dentok_solcitud: "Gestionar cita",
  resena_google_post_visita: "Petición de reseña en Google",
  bienvenida_portal_paciente: "Acceso al portal del paciente",
  presupuesto_pendiente: "Presupuesto enviado",
};

interface MetaTemplate {
  id?: string;
  name?: string;
  language?: string;
  status?: string;
  rejected_reason?: string;
}

function assertDireccion(user: ClinicUser) {
  const rol = (user.role || "").toLowerCase();
  if (!user.isSuperAdmin && (rol.includes("doctor") || rol.includes("dentista") || rol.includes("especialista"))) {
    throw new AuthError("Solo la dirección de la clínica puede gestionar las plantillas de WhatsApp.", 403);
  }
}

function buscarEnMeta(master: (typeof MASTER_TEMPLATES)[number], enMeta: MetaTemplate[]): MetaTemplate | undefined {
  const exacta = enMeta.find((t) => t.name === master.name && (t.language || "").startsWith("es"));
  if (exacta) return exacta;
  // Las plantillas con formulario (Flow) pueden existir con otro nombre en cuentas antiguas
  if (master.key === "welcome_booking") {
    return enMeta.find((t) => /coger_cita|agendar|welcome/.test((t.name || "").toLowerCase()));
  }
  if (master.key === "appointment_modify") {
    return enMeta.find((t) => /modificar_cita|modify/.test((t.name || "").toLowerCase()));
  }
  return undefined;
}

async function estadoPlantillas(clinicId: number) {
  const client = await getClientWhatsAppConfig(clinicId);
  if (!client?.whatsapp_waba_id) {
    throw new AuthError("Esta clínica no tiene una cuenta de WhatsApp Business conectada.", 400);
  }
  if (!process.env.META_WA_ACCESS_TOKEN) {
    throw new AuthError("Falta META_WA_ACCESS_TOKEN en el servidor: no se puede consultar Meta.", 500);
  }

  const enMeta = (await getWabaTemplates(client.whatsapp_waba_id)) as MetaTemplate[];
  const plantillas = MASTER_TEMPLATES.filter((m) => m.active).map((m) => {
    const encontrada = buscarEnMeta(m, enMeta);
    return {
      nombre: m.name,
      descripcion: DESCRIPCIONES[m.name] || m.name,
      estado: encontrada ? String(encontrada.status || "PENDING").toUpperCase() : "FALTA",
      nombreEnMeta: encontrada?.name || null,
      motivoRechazo: encontrada?.rejected_reason && encontrada.rejected_reason !== "NONE" ? encontrada.rejected_reason : null,
      // Las que llevan formulario (Flow) se crean al conectar la clínica, no desde aquí
      sePuedeCrear: !encontrada && !m.requiresFlowKey,
    };
  });

  return { wabaId: client.whatsapp_waba_id, plantillas };
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireClinicUser(request);
    assertDireccion(user);
    const data = await estadoPlantillas(user.clinicId);
    return NextResponse.json({ success: true, plantillas: data.plantillas });
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireClinicUser(request);
    assertDireccion(user);

    const body = (await request.json().catch(() => ({}))) as { nombres?: unknown };
    const pedidas = Array.isArray(body.nombres) ? body.nombres.map(String) : null;

    const { wabaId, plantillas } = await estadoPlantillas(user.clinicId);
    const aCrear = plantillas.filter((p) => p.sePuedeCrear && (!pedidas || pedidas.includes(p.nombre)));

    const resultados: Array<{ nombre: string; ok: boolean; estado?: string; error?: string }> = [];
    for (const p of aCrear) {
      const master = MASTER_TEMPLATES.find((m) => m.name === p.nombre);
      if (!master) continue;
      const res = await createMetaTemplate(wabaId, {
        name: master.name,
        category: master.category,
        language: master.language,
        components: master.components,
      });
      if (res?.id) {
        resultados.push({ nombre: master.name, ok: true, estado: String(res.status || "PENDING").toUpperCase() });
      } else {
        const error = res?.error?.error_user_msg || res?.error?.message || res?.message || "Meta no devolvió respuesta";
        resultados.push({ nombre: master.name, ok: false, error: String(error) });
      }
    }

    await writeAudit(request, user, {
      accion: "crear_plantillas_whatsapp",
      entidad: "whatsapp",
      entidadId: wabaId,
      detalle: { resultados },
    });

    const final = await estadoPlantillas(user.clinicId);
    return NextResponse.json({ success: true, resultados, plantillas: final.plantillas });
  } catch (err) {
    return authErrorResponse(err);
  }
}
