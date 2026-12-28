import { NextRequest, NextResponse } from "next/server";
import { requireClinicUser, exigirDireccion, authErrorResponse, AuthError } from "@/lib/server-auth";
import { adelantosHabilitadosEnClinica, margenMinimoAdelantoEnClinica } from "@/lib/slot-recovery";
import { esTipoClinicaValido, resolverTipoClinica } from "@/lib/especialidades-clinica";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "https://fgsxxowrwpbrotmwedrs.supabase.co";
const serviceKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "";

// El cliente se crea al primer uso (no al compilar): así el build no falla
// en entornos de Vercel donde aún no están configuradas las claves de Supabase.
let adminClientInstance: SupabaseClient | null = null;
function getAdminClient() {
  if (!adminClientInstance) {
    if (!serviceKey) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY en las variables de entorno.");
    adminClientInstance = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  }
  return adminClientInstance;
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireClinicUser(request);
    const clinicId = user.clinicId;

    const { data: clinica, error } = await getAdminClient()
      .from("clinicas")
      .select("*")
      .eq("id_clinica", clinicId)
      .maybeSingle();

    if (error) {
      console.error("[API Clinicas Settings GET] Error:", error);
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    if (!clinica) {
      return NextResponse.json({ success: false, error: "Clínica no encontrada" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      clinica: {
        id_clinica: clinica.id_clinica,
        nombre_clinica: clinica.nombre_clinica || "",
        nif: clinica.nif || "",
        direccion: clinica.direccion || "",
        ciudad: clinica.ciudad || "",
        pais: clinica.pais || "España",
        telefono: clinica.telefono || clinica.whatsapp_display_phone_number || "",
        email: clinica.email || "",
        descripcion: clinica.descripcion || "",
        maps: clinica.maps || "",
        duracion_cita_minutos: clinica.duracion_cita_minutos || 60,
        horas_recordatorio: clinica.horas_recordatorio || 24,
        timezone: clinica.timezone || "Europe/Madrid",
        horario_atencion: clinica.horario_atencion || null,
        phone_number_id: clinica.phone_number_id || clinica.whatsapp_phone_number_id || "",
        waba_id: clinica.waba_id || clinica.whatsapp_waba_id || "",
        whatsapp_display_phone_number: clinica.whatsapp_display_phone_number || "",
        whatsapp_verified_name: clinica.whatsapp_verified_name || "",
        whatsapp_connection_status: clinica.whatsapp_connection_status || (clinica.phone_number_id ? "connected" : "disconnected"),
        automation_enabled: clinica.automation_enabled !== false,
        adelantos_activos: adelantosHabilitadosEnClinica(clinica),
        adelantos_margen_min: margenMinimoAdelantoEnClinica(clinica),
        tipo_clinica: resolverTipoClinica(clinica),
        activo: clinica.activo !== false,
      },
    });
  } catch (err: any) {
    if (err instanceof AuthError) return authErrorResponse(err);
    console.error("[API Clinicas Settings GET] Unexpected error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireClinicUser(request);
    exigirDireccion(user, request);
    const body = await request.json();
    const clinicId = user.clinicId;

    if (!clinicId) {
      return NextResponse.json({ success: false, error: "ID de clínica no válido" }, { status: 400 });
    }

    const updatePayload: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (body.nombre_clinica !== undefined) updatePayload.nombre_clinica = body.nombre_clinica.trim();
    if (body.nif !== undefined) updatePayload.nif = body.nif.trim() || null;
    if (body.direccion !== undefined) updatePayload.direccion = body.direccion.trim() || null;
    if (body.ciudad !== undefined) updatePayload.ciudad = body.ciudad.trim() || null;
    if (body.pais !== undefined) updatePayload.pais = body.pais.trim() || null;
    if (body.telefono !== undefined) updatePayload.telefono = body.telefono.trim();
    if (body.email !== undefined) updatePayload.email = body.email.trim() || null;
    if (body.descripcion !== undefined) updatePayload.descripcion = body.descripcion.trim() || null;
    if (body.maps !== undefined) updatePayload.maps = body.maps.trim() || null;
    if (body.duracion_cita_minutos !== undefined) updatePayload.duracion_cita_minutos = Number(body.duracion_cita_minutos) || 60;
    if (body.horas_recordatorio !== undefined) updatePayload.horas_recordatorio = Number(body.horas_recordatorio) || 24;
    if (body.timezone !== undefined) updatePayload.timezone = body.timezone.trim() || "Europe/Madrid";

    if (
      body.adelantos_activos !== undefined ||
      body.adelantos_margen_min !== undefined ||
      body.tipo_clinica !== undefined
    ) {
      const { data: actual } = await getAdminClient()
        .from("clinicas")
        .select("horario_atencion")
        .eq("id_clinica", clinicId)
        .maybeSingle();
      const baseHorario =
        actual?.horario_atencion &&
        typeof actual.horario_atencion === "object" &&
        !Array.isArray(actual.horario_atencion)
          ? actual.horario_atencion
          : {};
      const nextHorario: Record<string, any> = { ...baseHorario };
      if (body.adelantos_activos !== undefined) {
        nextHorario.adelantos_activos = Boolean(body.adelantos_activos);
      }
      if (body.adelantos_margen_min !== undefined) {
        const parsedMargin = Number(body.adelantos_margen_min);
        if (Number.isFinite(parsedMargin) && parsedMargin >= 30 && parsedMargin <= 360) {
          nextHorario.adelantos_margen_min = Math.round(parsedMargin);
        }
      }
      if (body.tipo_clinica !== undefined && esTipoClinicaValido(body.tipo_clinica)) {
        nextHorario.tipo_clinica = body.tipo_clinica;
      }
      updatePayload.horario_atencion = nextHorario;
    }

    const { data: updated, error } = await getAdminClient()
      .from("clinicas")
      .update(updatePayload)
      .eq("id_clinica", clinicId)
      .select()
      .maybeSingle();

    if (error) {
      console.error("[API Clinicas Settings POST] Update error:", error);
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      clinica: updated,
      message: "Datos de la clínica guardados correctamente",
    });
  } catch (err: any) {
    if (err instanceof AuthError) return authErrorResponse(err);
    console.error("[API Clinicas Settings POST] Unexpected error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
