import { NextRequest, NextResponse } from "next/server";
import {
  requireClinicUser,
  getServiceClient,
  authErrorResponse,
  AuthError,
} from "@/lib/server-auth";
import { generarPinSeguro } from "@/lib/pin";
import { fijarPinDoctor } from "@/lib/pines-store";
import {
  esTipoClinicaValido,
  obtenerPerfilClinica,
  TipoClinicaId,
} from "@/lib/especialidades-clinica";
import { provisionWhatsAppClient } from "@/lib/whatsapp-service";
import { writeAudit } from "@/lib/audit";

/**
 * GET /api/admin/clinicas
 * Devuelve metadatos útiles para el asistente de alta de clínicas (solo SuperAdmin),
 * como el email de la Google Service Account con el que compartir calendarios.
 */
export async function GET(request: NextRequest) {
  try {
    const user = await requireClinicUser(request);
    if (!user.isSuperAdmin) {
      throw new AuthError("Solo el SuperAdmin puede acceder al alta de clínicas.", 403);
    }

    const serviceAccountEmail =
      process.env.GOOGLE_CLIENT_EMAIL ||
      process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ||
      null;

    return NextResponse.json({
      success: true,
      serviceAccountEmail,
    });
  } catch (err) {
    if (err instanceof AuthError) return authErrorResponse(err);
    return authErrorResponse(err);
  }
}

/**
 * POST /api/admin/clinicas
 * Alta transaccional completa de una nueva clínica SaaS (solo SuperAdmin):
 *  1. Crea usuario Auth de acceso del propietario/director (email confirmado)
 *  2. Inserta la clínica en `clinicas` con su tipo de especialidad y Motor Anti-Huecos activo
 *  3. Vincula `usuarios_clinica` (rol: 'admin')
 *  4. Crea los especialistas en `trabajadores_v2` con PIN inicial cifrado (sin hardcodes)
 *  5. Lanza el aprovisionamiento de WhatsApp Meta si ya se conectó WABA/Phone ID
 */
export async function POST(request: NextRequest) {
  let createdAuthUserId: string | null = null;
  const admin = getServiceClient();

  try {
    const user = await requireClinicUser(request);
    if (!user.isSuperAdmin) {
      throw new AuthError("Solo el SuperAdmin puede crear nuevas clínicas.", 403);
    }

    const body = await request.json();
    const clinicaInput = body?.clinica || {};
    const doctoresInput = Array.isArray(body?.doctores) ? body.doctores : [];
    const accessInput = body?.access || {};

    const nombreClinica = String(clinicaInput.nombre_clinica || "").trim();
    const telefono = String(clinicaInput.telefono || "").trim();
    const emailContacto = String(clinicaInput.email || "").trim().toLowerCase();
    const accessEmail = String(accessInput.email || "").trim().toLowerCase();
    const accessPassword = String(accessInput.password || "");

    if (!nombreClinica) {
      return NextResponse.json({ success: false, error: "El nombre de la clínica es obligatorio." }, { status: 400 });
    }
    if (!telefono) {
      return NextResponse.json({ success: false, error: "El teléfono de la clínica es obligatorio." }, { status: 400 });
    }
    if (!emailContacto) {
      return NextResponse.json({ success: false, error: "El email de contacto es obligatorio." }, { status: 400 });
    }
    if (!accessEmail || !accessEmail.includes("@")) {
      return NextResponse.json({ success: false, error: "El email de acceso del cliente no es válido." }, { status: 400 });
    }
    if (accessPassword.length < 6) {
      return NextResponse.json({ success: false, error: "La contraseña temporal debe tener al menos 6 caracteres." }, { status: 400 });
    }

    const validDoctors = doctoresInput
      .map((d: any) => ({
        nombre: String(d?.nombre || "").trim(),
        id_calendario_google: String(d?.id_calendario_google || "").trim() || null,
        especialidad: String(d?.especialidad || "").trim() || null,
        rol: String(d?.rol || "especialista").trim().slice(0, 40) || "especialista",
      }))
      .filter((d: any) => d.nombre.length > 0);

    if (validDoctors.length === 0) {
      return NextResponse.json({ success: false, error: "Añade al menos un especialista con nombre." }, { status: 400 });
    }

    const tipoClinica: TipoClinicaId = esTipoClinicaValido(clinicaInput.tipo_clinica)
      ? clinicaInput.tipo_clinica
      : "fisioterapia_policlinica";
    const perfil = obtenerPerfilClinica({ tipo_clinica: tipoClinica });

    // 1. Crear usuario de acceso en Supabase Auth (email verificado para que pueda iniciar sesión de inmediato)
    const { data: createdAuth, error: authCreateErr } = await admin.auth.admin.createUser({
      email: accessEmail,
      password: accessPassword,
      email_confirm: true,
      user_metadata: {
        nombre_clinica: nombreClinica,
        rol: "admin",
      },
    });

    if (authCreateErr || !createdAuth?.user?.id) {
      const msg = authCreateErr?.message || "No se pudo crear la cuenta de acceso del cliente.";
      const isDuplicate = /already|exists|registered/i.test(msg);
      return NextResponse.json(
        {
          success: false,
          error: isDuplicate
            ? `El correo ${accessEmail} ya tiene una cuenta registrada en ClinicNova. Usa otro correo de acceso.`
            : msg,
        },
        { status: isDuplicate ? 409 : 400 }
      );
    }

    createdAuthUserId = createdAuth.user.id;

    // 2. Preparar horario_atencion enriquecido con tipo_clinica y Motor Anti-Huecos activado por defecto
    const horarioBase =
      clinicaInput.horario_atencion &&
      typeof clinicaInput.horario_atencion === "object" &&
      !Array.isArray(clinicaInput.horario_atencion)
        ? clinicaInput.horario_atencion
        : {};

    const horarioCompleto = {
      ...horarioBase,
      tipo_clinica: tipoClinica,
      adelantos_activos: clinicaInput.adelantos_activos !== false,
      adelantos_margen_min: Number(clinicaInput.adelantos_margen_min) || 90,
    };

    const phoneNumberId = String(clinicaInput.phone_number_id || "").trim() || null;
    const wabaId = String(clinicaInput.waba_id || "").trim() || null;
    const displayPhone = String(clinicaInput.display_phone_number || "").trim() || null;
    const verifiedName = String(clinicaInput.verified_name || "").trim() || null;
    const mapsUrl = String(clinicaInput.maps || "").trim() || null;
    const duracionMin = Number(clinicaInput.duracion_cita_minutos) || perfil.defaultDurationMinutes;

    const { data: newClinic, error: clinicErr } = await admin
      .from("clinicas")
      .insert({
        nombre_clinica: nombreClinica,
        telefono,
        email: emailContacto,
        phone_number_id: phoneNumberId,
        waba_id: wabaId,
        whatsapp_waba_id: wabaId,
        whatsapp_phone_number_id: phoneNumberId,
        whatsapp_display_phone_number: displayPhone,
        whatsapp_verified_name: verifiedName,
        whatsapp_connection_status: phoneNumberId ? "connected" : "disconnected",
        automation_enabled: Boolean(phoneNumberId),
        direccion: String(clinicaInput.direccion || "").trim() || null,
        ciudad: String(clinicaInput.ciudad || "").trim() || null,
        maps: mapsUrl,
        timezone: String(clinicaInput.timezone || "Europe/Madrid").trim() || "Europe/Madrid",
        horas_recordatorio: Number(clinicaInput.horas_recordatorio) || 24,
        horario_atencion: horarioCompleto,
        duracion_cita_minutos: duracionMin,
        activo: true,
      })
      .select()
      .single();

    if (clinicErr || !newClinic?.id_clinica) {
      throw new Error(clinicErr?.message || "No se pudo insertar la clínica en base de datos.");
    }

    const newClinicId = Number(newClinic.id_clinica);

    // 3. Vincular el usuario propietario a la clínica en `usuarios_clinica`
    const { error: linkErr } = await admin.from("usuarios_clinica").upsert({
      user_id: createdAuthUserId,
      id_clinica: newClinicId,
      rol: "admin",
      created_at: new Date().toISOString(),
    });

    if (linkErr) {
      throw new Error(`Clínica creada, pero falló el vínculo de acceso del usuario: ${linkErr.message}`);
    }

    // 4. Insertar especialistas en `trabajadores_v2` con PIN cifrado y sin calendarios hardcodeados
    const doctorsCreated: Array<{ id_trabajador: number; nombre: string; especialidad: string; pin: string }> = [];

    for (const d of validDoctors) {
      const esp = d.especialidad || perfil.defaultSpecialty;
      const { data: insertedWorker, error: workerErr } = await admin
        .from("trabajadores_v2")
        .insert({
          id_clinica: newClinicId,
          nombre: d.nombre,
          id_calendario_google: d.id_calendario_google,
          especialidad: esp,
          rol: d.rol,
          activo: true,
          horario_trabajo: horarioBase,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .select("id_trabajador, nombre, especialidad")
        .single();

      if (!workerErr && insertedWorker?.id_trabajador) {
        const pin = generarPinSeguro();
        try {
          await fijarPinDoctor(newClinicId, Number(insertedWorker.id_trabajador), pin);
        } catch (pinErr) {
          console.warn("[API Admin Clinicas] No se pudo guardar PIN inicial del especialista:", pinErr);
        }
        doctorsCreated.push({
          id_trabajador: Number(insertedWorker.id_trabajador),
          nombre: insertedWorker.nombre,
          especialidad: insertedWorker.especialidad || esp,
          pin,
        });
      }
    }

    // 5. Auditoría + aprovisionamiento automático de WhatsApp si ya se vinculó WABA/Phone ID
    await writeAudit(request, user, {
      accion: "crear_clinica",
      entidad: "clinica",
      entidadId: newClinicId,
      detalle: {
        nombre_clinica: nombreClinica,
        tipo_clinica: tipoClinica,
        access_email: accessEmail,
        especialistas: doctorsCreated.length,
        whatsapp_conectado: Boolean(phoneNumberId && wabaId),
      },
    });

    let provisioningStatus: string = "not_started";
    if (wabaId && phoneNumberId) {
      try {
        const prov = await provisionWhatsAppClient(newClinicId);
        provisioningStatus = prov.status || (prov.success ? "ready" : "error");
      } catch (provErr) {
        console.warn("[API Admin Clinicas] Provisioning WhatsApp diferido:", provErr);
        provisioningStatus = "pending";
      }
    }

    return NextResponse.json({
      success: true,
      clinica: newClinic,
      accessEmail,
      doctores: doctorsCreated,
      provisioningStatus,
      message: "Clínica creada con acceso real y especialistas configurados.",
    });
  } catch (err: any) {
    // Limpieza si se creó el usuario Auth pero falló la creación en BD
    if (createdAuthUserId) {
      try {
        await admin.auth.admin.deleteUser(createdAuthUserId);
      } catch (cleanupErr) {
        console.warn("[API Admin Clinicas] Error limpiando usuario Auth tras fallo:", cleanupErr);
      }
    }
    if (err instanceof AuthError) return authErrorResponse(err);
    console.error("[API Admin Clinicas POST] Error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Error inesperado creando la clínica." },
      { status: 500 }
    );
  }
}
