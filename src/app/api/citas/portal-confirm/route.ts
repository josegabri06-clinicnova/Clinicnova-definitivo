import { NextRequest, NextResponse } from "next/server";
import { DateTime } from "luxon";
import { supabase, normalizeAppointmentStatus } from "@/lib/supabase";

/**
 * POST /api/citas/portal-confirm
 * El paciente confirma su asistencia desde el Portal del Paciente.
 * Body: { id: number, clinic: number, phone: string }
 *
 * Solo confirma si la cita es de esa clínica, el teléfono coincide con el de la cita,
 * está «Pendiente» o «Confirmada» y todavía no ha pasado.
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as { id?: unknown; clinic?: unknown; phone?: unknown };
    const id = Number(body.id);
    const clinicId = Number(body.clinic);
    const phoneDigits = String(body.phone || "").replace(/\D/g, "");

    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(clinicId) || clinicId <= 0 || phoneDigits.length < 9) {
      return NextResponse.json({ success: false, error: "Datos de la cita incompletos." }, { status: 400 });
    }
    if (!supabase) {
      return NextResponse.json({ success: false, error: "Servicio no disponible." }, { status: 503 });
    }

    const { data: cita, error } = await supabase
      .from("citas_generadas_v2")
      .select("id_cita, id_clinica, telefono, estado, fecha, notas")
      .eq("id_cita", id)
      .eq("id_clinica", clinicId)
      .maybeSingle();

    if (error) throw error;

    const citaPhone = String(cita?.telefono || "").replace(/\D/g, "");
    if (!cita || !citaPhone || citaPhone.slice(-9) !== phoneDigits.slice(-9)) {
      return NextResponse.json({ success: false, error: "No hemos encontrado esta cita." }, { status: 404 });
    }

    const estado = normalizeAppointmentStatus(cita.estado);
    if (estado !== "Pendiente" && estado !== "Confirmada") {
      return NextResponse.json(
        { success: false, error: "Esta cita ya no se puede confirmar. Si necesitas ayuda, llama a la clínica." },
        { status: 409 }
      );
    }

    const fechaCita = cita.fecha ? DateTime.fromISO(cita.fecha) : null;
    if (!fechaCita || !fechaCita.isValid || fechaCita < DateTime.now()) {
      return NextResponse.json({ success: false, error: "Esta cita ya ha pasado." }, { status: 409 });
    }

    const notas = String(cita.notas || "");
    const yaConfirmada = notas.toLowerCase().includes("asistencia confirmada");
    const nuevasNotas = yaConfirmada
      ? notas
      : notas
        ? `${notas} | ✅ Asistencia confirmada en el portal`
        : "✅ Asistencia confirmada en el portal";

    const { error: updError } = await supabase
      .from("citas_generadas_v2")
      .update({ estado: "Confirmada", notas: nuevasNotas, updated_at: new Date().toISOString() })
      .eq("id_cita", id)
      .eq("id_clinica", clinicId);

    if (updError) throw updError;

    return NextResponse.json({ success: true, status: "Confirmada", attendanceConfirmed: true });
  } catch (err) {
    console.error("[Portal Confirm API] Error:", err);
    return NextResponse.json({ success: false, error: "No se pudo confirmar la cita. Inténtalo de nuevo." }, { status: 500 });
  }
}
