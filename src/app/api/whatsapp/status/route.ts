import { NextRequest, NextResponse } from "next/server";
import {
  requireClinicUser,
  exigirDireccion,
  clinicaPermitida,
  getServiceClient,
  authErrorResponse,
  AuthError,
} from "@/lib/server-auth";
import { writeAudit } from "@/lib/audit";
import { isSenderPhoneNumberDisabled } from "@/lib/whatsapp";

const GRAPH_API_URL = "https://graph.facebook.com/v21.0";

type WhatsAppStatusAction = "pause" | "resume" | "disconnect";

export async function POST(request: NextRequest) {
  try {
    const user = await requireClinicUser(request);
    exigirDireccion(
      user,
      request,
      "Entra como Director General (con su PIN) para pausar o desconectar el WhatsApp de la clínica."
    );

    const body = (await request.json().catch(() => ({}))) as {
      action?: WhatsAppStatusAction;
      clinicId?: number;
      clearCredentials?: boolean;
      deactivateClinic?: boolean;
    };

    const action = body.action;
    if (!action || !["pause", "resume", "disconnect"].includes(action)) {
      return NextResponse.json(
        { success: false, error: "Acción no válida. Usa 'pause', 'resume' o 'disconnect'." },
        { status: 400 }
      );
    }

    const clinicId = clinicaPermitida(user, body.clinicId);
    const db = getServiceClient();
    const nowIso = new Date().toISOString();

    const { data: clinica, error: fetchErr } = await db
      .from("clinicas")
      .select("*")
      .eq("id_clinica", clinicId)
      .maybeSingle();

    if (fetchErr || !clinica) {
      return NextResponse.json(
        { success: false, error: "Clínica no encontrada." },
        { status: 404 }
      );
    }

    const wabaId = String(clinica.whatsapp_waba_id || clinica.waba_id || "").trim();
    const phoneNumberId = String(clinica.whatsapp_phone_number_id || clinica.phone_number_id || "").trim();
    const metaToken = process.env.META_WA_ACCESS_TOKEN || "";

    // -------------------------------------------------------------------------
    // 1. PAUSAR AUTOMATIZACIÓN (Mantiene vinculación WABA, detiene bot y crons)
    // -------------------------------------------------------------------------
    if (action === "pause") {
      const { error: updErr } = await db
        .from("clinicas")
        .update({
          automation_enabled: false,
          updated_at: nowIso,
        })
        .eq("id_clinica", clinicId);

      if (updErr) {
        return NextResponse.json({ success: false, error: updErr.message }, { status: 500 });
      }

      await db
        .from("whatsapp_conversations")
        .update({ automation_enabled: false, updated_at: nowIso })
        .eq("client_id", clinicId);

      await writeAudit(request, { ...user, clinicId }, {
        accion: "pausar_automatizacion_whatsapp",
        entidad: "clinica",
        entidadId: clinicId,
        detalle: { phone_number_id: phoneNumberId, waba_id: wabaId },
      });

      return NextResponse.json({
        success: true,
        message: "Automatización de WhatsApp en pausa. El bot, el asistente IA y los recordatorios automáticos están detenidos.",
        state: {
          activo: clinica.activo !== false,
          automation_enabled: false,
          whatsapp_connection_status: clinica.whatsapp_connection_status || "connected",
          phone_number_id: phoneNumberId,
          waba_id: wabaId,
        },
      });
    }

    // -------------------------------------------------------------------------
    // 2. REANUDAR AUTOMATIZACIÓN (Reactiva bot, crons y suscripción WABA en Meta)
    // -------------------------------------------------------------------------
    if (action === "resume") {
      if (!phoneNumberId) {
        return NextResponse.json(
          {
            success: false,
            error: "Esta clínica no tiene un Phone Number ID vinculado. Usa el botón de Vincular WhatsApp con Meta.",
          },
          { status: 400 }
        );
      }

      if (isSenderPhoneNumberDisabled(phoneNumberId)) {
        return NextResponse.json(
          {
            success: false,
            error: "Este número (+34 636 96 11 03 / externo) está bloqueado por seguridad en el cortafuegos de ClinicNova. Vincula un número oficial de clínica.",
          },
          { status: 409 }
        );
      }

      let metaSubscribed = false;
      if (wabaId && metaToken) {
        try {
          const subRes = await fetch(`${GRAPH_API_URL}/${wabaId}/subscribed_apps`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${metaToken}`,
              "Content-Type": "application/json",
            },
          });
          const subData = await subRes.json().catch(() => ({}));
          metaSubscribed = Boolean(subRes.ok && subData?.success);
        } catch (subErr) {
          console.warn("[WhatsApp Status API] Error re-suscribiendo WABA en Meta:", subErr);
        }
      }

      const { error: updErr } = await db
        .from("clinicas")
        .update({
          activo: true,
          automation_enabled: true,
          whatsapp_connection_status: "connected",
          updated_at: nowIso,
        })
        .eq("id_clinica", clinicId);

      if (updErr) {
        return NextResponse.json({ success: false, error: updErr.message }, { status: 500 });
      }

      await db
        .from("whatsapp_conversations")
        .update({ automation_enabled: true, updated_at: nowIso })
        .eq("client_id", clinicId);

      await writeAudit(request, { ...user, clinicId }, {
        accion: "reanudar_automatizacion_whatsapp",
        entidad: "clinica",
        entidadId: clinicId,
        detalle: { phone_number_id: phoneNumberId, waba_id: wabaId, meta_subscribed: metaSubscribed },
      });

      return NextResponse.json({
        success: true,
        message: "Automatización de WhatsApp reactivada y conectada con Meta Cloud API.",
        state: {
          activo: true,
          automation_enabled: true,
          whatsapp_connection_status: "connected",
          phone_number_id: phoneNumberId,
          waba_id: wabaId,
          meta_subscribed: metaSubscribed,
        },
      });
    }

    // -------------------------------------------------------------------------
    // 3. DESCONECTAR WHATSAPP DE META (Protocolo completo: DELETE subscribed_apps + apagar BD)
    // -------------------------------------------------------------------------
    let metaUnsubscribed = false;
    let metaSkipReason: string | null = null;

    if (wabaId && metaToken) {
      // Seguridad multi-tenant: solo desuscribir la WABA en Meta si ninguna otra clínica activa comparte ese mismo WABA ID
      const cleanWaba = wabaId.replace(/[^0-9]/g, "");
      const { data: sharedClinics } = cleanWaba
        ? await db
            .from("clinicas")
            .select("id_clinica")
            .neq("id_clinica", clinicId)
            .eq("activo", true)
            .neq("whatsapp_connection_status", "disconnected")
            .or(`whatsapp_waba_id.eq.${cleanWaba},waba_id.eq.${cleanWaba}`)
            .limit(1)
        : { data: null };

      if (sharedClinics && sharedClinics.length > 0) {
        metaSkipReason = "waba_compartida_con_otra_clinica_activa";
      } else {
        try {
          const delRes = await fetch(`${GRAPH_API_URL}/${cleanWaba}/subscribed_apps`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${metaToken}` },
          });
          const delData = await delRes.json().catch(() => ({}));
          metaUnsubscribed = Boolean(delRes.ok && delData?.success);
          if (!metaUnsubscribed) {
            console.warn(`[WhatsApp Status API] Respuesta de Meta al desuscribir WABA ${cleanWaba}:`, delData);
          }
        } catch (delErr) {
          console.error(`[WhatsApp Status API] Error llamando a DELETE /${cleanWaba}/subscribed_apps:`, delErr);
        }
      }
    }

    const clearCredentials = Boolean(body.clearCredentials);
    const deactivateClinic = Boolean(body.deactivateClinic && user.isSuperAdmin);

    const clinicUpdates: Record<string, unknown> = {
      automation_enabled: false,
      asistente_ia_activo: false,
      whatsapp_connection_status: "disconnected",
      updated_at: nowIso,
    };

    if (deactivateClinic) {
      clinicUpdates.activo = false;
    }

    if (clearCredentials) {
      clinicUpdates.phone_number_id = null;
      clinicUpdates.whatsapp_phone_number_id = null;
      clinicUpdates.waba_id = null;
      clinicUpdates.whatsapp_waba_id = null;
      clinicUpdates.whatsapp_display_phone_number = null;
      clinicUpdates.whatsapp_verified_name = null;
    }

    const { error: discErr } = await db
      .from("clinicas")
      .update(clinicUpdates)
      .eq("id_clinica", clinicId);

    if (discErr) {
      return NextResponse.json({ success: false, error: discErr.message }, { status: 500 });
    }

    const convFilter = phoneNumberId && /^\d+$/.test(phoneNumberId)
      ? `client_id.eq.${clinicId},phone_number_id.eq.${phoneNumberId}`
      : `client_id.eq.${clinicId}`;

    await db
      .from("whatsapp_conversations")
      .update({ automation_enabled: false, updated_at: nowIso })
      .or(convFilter);

    await writeAudit(request, { ...user, clinicId }, {
      accion: "desconectar_whatsapp_meta",
      entidad: "clinica",
      entidadId: clinicId,
      detalle: {
        previous_phone_number_id: phoneNumberId,
        previous_waba_id: wabaId,
        meta_unsubscribed: metaUnsubscribed,
        meta_skip_reason: metaSkipReason,
        clear_credentials: clearCredentials,
        deactivate_clinic: deactivateClinic,
      },
    });

    return NextResponse.json({
      success: true,
      message: metaUnsubscribed
        ? "WhatsApp desconectado de Meta Cloud API (webhook desuscrito) y automatizaciones apagadas."
        : "WhatsApp marcado como desconectado y todas las automatizaciones de la clínica han sido detenidas.",
      state: {
        activo: deactivateClinic ? false : clinica.activo !== false,
        automation_enabled: false,
        whatsapp_connection_status: "disconnected",
        phone_number_id: clearCredentials ? "" : phoneNumberId,
        waba_id: clearCredentials ? "" : wabaId,
        display_phone_number: clearCredentials ? "" : (clinica.whatsapp_display_phone_number || clinica.telefono || ""),
        verified_name: clearCredentials ? "" : (clinica.whatsapp_verified_name || ""),
        meta_unsubscribed: metaUnsubscribed,
      },
    });
  } catch (err) {
    if (err instanceof AuthError) return authErrorResponse(err);
    console.error("[WhatsApp Status API] Error inesperado:", err);
    return NextResponse.json(
      { success: false, error: "Error interno al actualizar el estado de WhatsApp." },
      { status: 500 }
    );
  }
}
