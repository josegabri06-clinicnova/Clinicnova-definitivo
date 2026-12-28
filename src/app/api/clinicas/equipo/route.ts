import { NextRequest, NextResponse } from "next/server";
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

import { DOCTOR_PALETTES, getDoctorPalette } from "@/lib/doctor-palette";
import { requireClinicUser, authErrorResponse, AuthError } from "@/lib/server-auth";
import { obtenerPerfilClinica, resolverTipoClinica } from "@/lib/especialidades-clinica";
import { leerPerfil, motivoPinDebil, generarPinSeguro, minutosBloqueo } from "@/lib/pin";
import { fijarPinDoctor, leerPinesDoctores, pinAntiguo } from "@/lib/pines-store";
import { writeAudit } from "@/lib/audit";
import { isSuperAdminEmail } from "@/utils/superadmin";

/** Rol para el equipo de una clínica. Nadie puede nombrar superadmin desde aquí. */
function rolSeguro(rol: unknown): string {
  const r = String(rol || "doctor").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 40) || "doctor";
  if (r.toLowerCase().replace(/[^a-z]/g, "").includes("super")) throw new AuthError("Rol no permitido.", 403);
  return r;
}

/** Dirección de acceso fija (antes salía de la cabecera Origin de la petición). */
function urlNuevaContrasena(): string {
  return `${process.env.NEXT_PUBLIC_SITE_URL || "https://clinic-nova.com"}/admin/nueva-contrasena`;
}

/**
 * ¿Ese correo es de una cuenta que no debe tocar esta clínica? (superadmin, ya vinculada a otra
 * clínica o que ya ha entrado alguna vez). En esos casos nunca se devuelve un enlace de acceso
 * directo: quien lo tuviera podría cambiar la contraseña de esa persona y entrar con su cuenta.
 */
async function cuentaAjena(email: string, clinicId: number): Promise<{ ajena: boolean; otraClinica: boolean; userId: string | null }> {
  if (isSuperAdminEmail(email)) return { ajena: true, otraClinica: true, userId: null };
  const db = getAdminClient();
  const { data } = await db.rpc("clinicnova_buscar_usuario_por_email", { p_email: email }).maybeSingle();
  let usuario = data as { id: string; last_sign_in_at: string | null } | null;
  if (!usuario) {
    // Sin la función SQL: búsqueda en la primera página de usuarios
    const { data: lista } = await db.auth.admin.listUsers({ perPage: 1000 });
    const u = lista?.users?.find((x) => x.email?.toLowerCase() === email);
    usuario = u ? { id: u.id, last_sign_in_at: u.last_sign_in_at || null } : null;
  }
  if (!usuario) return { ajena: false, otraClinica: false, userId: null };
  const { data: membresias } = await db.from("usuarios_clinica").select("id_clinica, rol").eq("user_id", usuario.id);
  const otraClinica = (membresias || []).some((m) => Number(m.id_clinica) !== Number(clinicId) || m.rol === "superadmin");
  return { ajena: otraClinica || Boolean(usuario.last_sign_in_at), otraClinica, userId: usuario.id };
}

// GET: Obtener equipo y doctores de una clínica
export async function GET(request: NextRequest) {
  try {
    // La clínica sale de la sesión (y, para superadmin, de la clínica elegida en el selector)
    const user = await requireClinicUser(request);
    const clinicId = user.clinicId;

    const [{ data: workers, error }, { data: clinicaData }] = await Promise.all([
      getAdminClient()
        .from("trabajadores_v2")
        .select("*")
        .eq("id_clinica", clinicId)
        .order("id_trabajador", { ascending: true }),
      getAdminClient()
        .from("clinicas")
        .select("nombre_clinica, descripcion, horario_atencion")
        .eq("id_clinica", clinicId)
        .maybeSingle(),
    ]);

    if (error) {
      console.error("[API Clinicas Equipo GET] Error:", error);
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    const tipoClinica = resolverTipoClinica(clinicaData || undefined);
    const perfilClinica = obtenerPerfilClinica(clinicaData || undefined);
    const pines = await leerPinesDoctores(clinicId);
    const formattedWorkers = (workers || []).map((w, index) => {
      const palette = getDoctorPalette(w.id_trabajador || index);
      const cleanName = (w.nombre || "").trim();
      const displayName = cleanName.startsWith("Dr") || cleanName.startsWith("Dra") || cleanName.startsWith("👨‍⚕️") || cleanName.startsWith("👩‍⚕️")
        ? cleanName
        : `Dr. ${cleanName}`;
      // Los PIN están cifrados y nunca salen del servidor: solo se indica si hay uno configurado
      const estadoPin = pines.porId.get(Number(w.id_trabajador));
      const tienePin = Boolean(estadoPin?.hash || pinAntiguo(w));

      return {
        id_trabajador: w.id_trabajador,
        id_clinica: w.id_clinica,
        nombre: w.nombre,
        displayName: displayName,
        email: w.email || "",
        telefono: w.telefono || "",
        rol: w.rol || "doctor",
        especialidad: w.especialidad || perfilClinica.defaultSpecialty,
        id_calendario_google: w.id_calendario_google || "",
        activo: w.activo !== false,
        tienePin,
        pinBloqueadoMinutos: minutosBloqueo(estadoPin),
        palette: palette,
      };
    });

    return NextResponse.json({
      success: true,
      tipo_clinica: tipoClinica,
      doctores: formattedWorkers,
      total: formattedWorkers.length,
      activos: formattedWorkers.filter(w => w.activo).length,
    });
  } catch (err: any) {
    if (err instanceof AuthError) return authErrorResponse(err);
    console.error("[API Clinicas Equipo GET] Unexpected error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// POST: Crear, actualizar o dar de baja miembros del equipo (doctores)
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      action = "create", // 'create' | 'update' | 'toggle_active' | 'delete'
      id_trabajador,
      clinicId = 1,
      nombre,
      email,
      telefono,
      especialidad,
      rol,
      id_calendario_google,
      activo,
      password, // Para crear subcuenta de acceso
      crearSubcuenta = false,
      pin,
    } = body;

    void clinicId;
    const user = await requireClinicUser(request);
    const resolvedClinicId = user.clinicId;

    // Gestionar el equipo es cosa de la dirección: exige el perfil de Director (entrado con su PIN)
    const perfil = leerPerfil(request.headers.get("x-profile-token"), user.userId, user.clinicId);
    if (perfil?.tipo !== "admin" && !user.isSuperAdmin) {
      throw new AuthError("Entra como Director General (con su PIN) para gestionar el equipo.", 403);
    }
    await writeAudit(request, user, {
      accion: `equipo_${String(action)}`.slice(0, 80),
      entidad: "trabajador",
      entidadId: id_trabajador ?? null,
      detalle: { nombre: nombre ?? null, email: email ?? null },
    });

    if (action === "create") {
      if (!nombre || !nombre.trim()) {
        return NextResponse.json({ success: false, error: "El nombre del doctor es obligatorio" }, { status: 400 });
      }

      const cleanName = nombre.trim();
      const cleanEmail = (email || "").trim().toLowerCase();
      const cleanPin = pin ? String(pin).trim() : generarPinSeguro();
      const motivoPin = motivoPinDebil(cleanPin);
      if (motivoPin) {
        return NextResponse.json({ success: false, error: motivoPin }, { status: 400 });
      }
      let createdUserId: string | null = null;
      let emailSent = false;
      let inviteLink: string | null = null;
      const rolNuevo = rolSeguro(rol);

      const redirectUrl = urlNuevaContrasena();
      const cuenta = cleanEmail ? await cuentaAjena(cleanEmail, resolvedClinicId) : { ajena: false, otraClinica: false, userId: null };
      if (cuenta.otraClinica) {
        return NextResponse.json(
          { success: false, error: "Ese correo ya pertenece a una cuenta de otra clínica. Usa otro correo para este miembro del equipo." },
          { status: 409 },
        );
      }

      // 1. Si se solicita crear subcuenta y hay email, enviar correo automático de invitación / acceso
      if ((crearSubcuenta || cleanEmail) && cleanEmail) {
        try {
          // Intentamos enviar invitación formal por correo mediante Supabase Auth
          const { data: inviteRes, error: inviteErr } = await getAdminClient().auth.admin.inviteUserByEmail(cleanEmail, {
            redirectTo: redirectUrl,
            data: {
              full_name: cleanName,
              role: rolNuevo,
              clinic_id: resolvedClinicId,
            },
          });

          if (!inviteErr && inviteRes?.user) {
            createdUserId = inviteRes.user.id;
            emailSent = true;
            console.log(`[API Clinicas Equipo] Correo de invitación enviado exitosamente a ${cleanEmail}`);
          } else {
            console.warn("[API Clinicas Equipo] Aviso inviteUserByEmail:", inviteErr?.message);

            // Si el correo ya existía en Auth, enviamos email de recuperación para configurar su clave
            const { error: resetErr } = await getAdminClient().auth.resetPasswordForEmail(cleanEmail, {
              redirectTo: redirectUrl,
            });

            if (!resetErr) {
              emailSent = true;
              console.log(`[API Clinicas Equipo] Correo de activación/reset enviado a ${cleanEmail}`);
            } else {
              console.warn("[API Clinicas Equipo] Error en resetPasswordForEmail:", resetErr.message);
            }

            // ¿Ya existía el usuario? (comprobado arriba que no es de otra clínica)
            if (cuenta.userId) {
              createdUserId = cuenta.userId;
            } else {
              // Si no existía y falló el envío SMTP nativo, creamos el usuario en Auth
              const { data: authUser } = await getAdminClient().auth.admin.createUser({
                email: cleanEmail,
                email_confirm: true,
                user_metadata: {
                  full_name: cleanName,
                  role: rolNuevo,
                  clinic_id: resolvedClinicId,
                },
              });
              if (authUser?.user) {
                createdUserId = authUser.user.id;
              }
            }
          }

          // Enlace de activación de respaldo: solo para cuentas nuevas que nunca han entrado
          if (!cuenta.ajena) try {
            const { data: linkData } = await getAdminClient().auth.admin.generateLink({
              type: "recovery",
              email: cleanEmail,
              options: { redirectTo: redirectUrl },
            });
            if (linkData?.properties?.action_link) {
              inviteLink = linkData.properties.action_link;
            }
          } catch (linkExc) {
            console.warn("[API Clinicas Equipo] generateLink warning:", linkExc);
          }
        } catch (authException: any) {
          console.warn("[API Clinicas Equipo] Excepción gestionando Auth del doctor:", authException);
        }
      }

      // 2. Insertar en trabajadores_v2
      const { data: newWorker, error: insertError } = await getAdminClient()
        .from("trabajadores_v2")
        .insert({
          id_clinica: resolvedClinicId,
          nombre: cleanName,
          email: cleanEmail || null,
          telefono: (telefono || "").trim() || null,
          especialidad: (especialidad || "Consulta General").trim(),
          rol: rolNuevo,
          id_calendario_google: (id_calendario_google || "").trim() || null,
          activo: activo !== false,
          horario_trabajo: {},
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .select()
        .single();

      if (insertError) {
        console.error("[API Clinicas Equipo] Error insertando trabajador:", insertError);
        return NextResponse.json({ success: false, error: insertError.message }, { status: 500 });
      }

      // PIN cifrado en la tabla protegida (nunca en la ficha del doctor)
      if (newWorker?.id_trabajador) {
        await fijarPinDoctor(resolvedClinicId, Number(newWorker.id_trabajador), cleanPin);
      }

      // 3. Vincular en usuarios_clinica si se creó o asoció un usuario Auth
      if (createdUserId) {
        try {
          await getAdminClient().from("usuarios_clinica").upsert({
            user_id: createdUserId,
            id_clinica: resolvedClinicId,
            rol: rolNuevo,
            created_at: new Date().toISOString(),
          });
        } catch (uErr) {
          console.warn("[API Clinicas Equipo] Error vinculando usuarios_clinica:", uErr);
        }
      }

      return NextResponse.json({
        success: true,
        message: emailSent
          ? `Doctor añadido con éxito (PIN: ${cleanPin}) y correo automático enviado a ${cleanEmail}.`
          : `Doctor añadido correctamente con PIN ${cleanPin}.`,
        worker: newWorker,
        pin: cleanPin,
        subcuentaCreada: Boolean(createdUserId),
        emailSent,
        inviteLink,
      });

    } else if (action === "update" && id_trabajador) {
      const updateData: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };

      if (nombre !== undefined) updateData.nombre = nombre.trim();
      if (email !== undefined) updateData.email = email.trim().toLowerCase() || null;
      if (telefono !== undefined) updateData.telefono = telefono.trim() || null;
      if (especialidad !== undefined) updateData.especialidad = especialidad.trim();
      if (rol !== undefined) updateData.rol = rolSeguro(rol);
      if (id_calendario_google !== undefined) updateData.id_calendario_google = id_calendario_google.trim() || null;
      if (activo !== undefined) updateData.activo = Boolean(activo);

      let pinNuevo: string | null = null;
      if (pin !== undefined && String(pin).trim() !== "") {
        pinNuevo = String(pin).trim();
        const motivoPin = motivoPinDebil(pinNuevo);
        if (motivoPin) {
          return NextResponse.json({ success: false, error: motivoPin }, { status: 400 });
        }
      }

      const { data: updated, error } = await getAdminClient()
        .from("trabajadores_v2")
        .update(updateData)
        .eq("id_trabajador", Number(id_trabajador))
        .eq("id_clinica", resolvedClinicId)
        .select()
        .single();

      if (error) {
        console.error("[API Clinicas Equipo] Error actualizando trabajador:", error);
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }

      if (pinNuevo) await fijarPinDoctor(resolvedClinicId, Number(id_trabajador), pinNuevo);

      return NextResponse.json({
        success: true,
        message: "Doctor actualizado correctamente",
        worker: updated,
      });

    } else if (action === "toggle_active" && id_trabajador) {
      const { data: current } = await getAdminClient()
        .from("trabajadores_v2")
        .select("activo")
        .eq("id_trabajador", Number(id_trabajador))
        .eq("id_clinica", resolvedClinicId)
        .single();

      const newStatus = !current?.activo;

      const { data: updated, error } = await getAdminClient()
        .from("trabajadores_v2")
        .update({ activo: newStatus, updated_at: new Date().toISOString() })
        .eq("id_trabajador", Number(id_trabajador))
        .eq("id_clinica", resolvedClinicId)
        .select()
        .single();

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        message: `Estado actualizado a ${newStatus ? 'Activo' : 'Inactivo'}`,
        worker: updated,
      });

    } else if (action === "delete" && id_trabajador) {
      // Marcamos como inactivo por integridad referencial histórica con citas
      const { data: updated, error } = await getAdminClient()
        .from("trabajadores_v2")
        .update({ activo: false, updated_at: new Date().toISOString() })
        .eq("id_trabajador", Number(id_trabajador))
        .eq("id_clinica", resolvedClinicId)
        .select()
        .single();

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        message: "Doctor dado de baja con éxito",
        worker: updated,
      });

    } else if (action === "resend_invite") {
      const cleanEmail = (email || "").trim().toLowerCase();
      if (!cleanEmail) {
        return NextResponse.json({ success: false, error: "El email del doctor es requerido para enviar la invitación" }, { status: 400 });
      }
      const { data: miembro } = await getAdminClient()
        .from("trabajadores_v2")
        .select("id_trabajador")
        .eq("id_clinica", resolvedClinicId)
        .ilike("email", cleanEmail)
        .limit(1)
        .maybeSingle();
      if (!miembro) {
        return NextResponse.json({ success: false, error: "Ese correo no pertenece a ningún miembro del equipo de esta clínica." }, { status: 404 });
      }

      const redirectUrl = urlNuevaContrasena();
      const cuenta = await cuentaAjena(cleanEmail, resolvedClinicId);

      let emailSent = false;
      let inviteLink: string | null = null;

      try {
        const { data: inviteRes, error: inviteErr } = await getAdminClient().auth.admin.inviteUserByEmail(cleanEmail, {
          redirectTo: redirectUrl,
          data: {
            role: rolSeguro(rol),
            clinic_id: resolvedClinicId,
          },
        });

        if (!inviteErr && inviteRes?.user) {
          emailSent = true;
        } else {
          // Si el usuario ya existe o dio aviso, enviar correo de reseteo para establecer contraseña
          const { error: resetErr } = await getAdminClient().auth.resetPasswordForEmail(cleanEmail, {
            redirectTo: redirectUrl,
          });
          if (!resetErr) {
            emailSent = true;
          } else {
            console.warn("[API Clinicas Equipo] Error resending invite reset:", resetErr.message);
          }
        }

        // Enlace directo de respaldo: solo para cuentas que nunca han entrado y no son de otra clínica.
        // A las demás solo les llega el correo (si no, se podría entrar en la cuenta de otra persona).
        if (!cuenta.ajena) try {
          const { data: linkData } = await getAdminClient().auth.admin.generateLink({
            type: "recovery",
            email: cleanEmail,
            options: { redirectTo: redirectUrl },
          });
          if (linkData?.properties?.action_link) {
            inviteLink = linkData.properties.action_link;
          }
        } catch (lErr) {
          console.warn("[API Clinicas Equipo] generateLink warning:", lErr);
        }

        return NextResponse.json({
          success: true,
          emailSent,
          inviteLink,
          message: emailSent
            ? `Correo automático de invitación enviado con éxito a ${cleanEmail}`
            : `Invitación procesada. Puedes utilizar el enlace de acceso directo generado.`,
        });
      } catch (err: any) {
        console.error("[API Clinicas Equipo resend_invite] Error:", err);
        return NextResponse.json({ success: false, error: err.message }, { status: 500 });
      }

    } else if (action === "verify_pin" || action === "update_pin") {
      // Sustituido por /api/perfiles (PIN cifrados, bloqueo por intentos y perfil firmado)
      return NextResponse.json({ success: false, error: "Esta acción se ha movido a /api/perfiles." }, { status: 410 });
    }

    return NextResponse.json({ success: false, error: "Acción no reconocida o parámetros incompletos" }, { status: 400 });
  } catch (err: any) {
    if (err instanceof AuthError) return authErrorResponse(err);
    console.error("[API Clinicas Equipo POST] Unexpected error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
