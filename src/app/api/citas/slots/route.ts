import { limitarPorIp } from "@/lib/rate-limit";
import { NextRequest, NextResponse } from "next/server";
import { getAvailableSlots } from "@/lib/google-calendar";
import { getCalendarForWorker, buscarClinica, resolverTrabajador } from "@/lib/supabase";

export async function GET(request: NextRequest) {
  const limitado = await limitarPorIp(request, "slots", 90, 60);
  if (limitado) return limitado;
  try {
    const { searchParams } = new URL(request.url);
    const date = searchParams.get("date"); // YYYY-MM-DD
    const clinicId = Number(searchParams.get("clinicId") || searchParams.get("clinic") || 0);
    if (!clinicId) {
      return NextResponse.json({ success: false, error: "Falta la clínica." }, { status: 400 });
    }
    const workerIdParam = searchParams.get("workerId") || searchParams.get("doctorId");
    const duration = Number(searchParams.get("duration") || "30");

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json(
        { success: false, error: "Parámetro 'date' inválido (debe ser YYYY-MM-DD)" },
        { status: 400 }
      );
    }

    let workerIdNum: number | undefined = undefined;
    let customCalendarId: string | undefined = undefined;

    if (!(await buscarClinica(clinicId))) {
      return NextResponse.json({ success: false, error: "Clínica no encontrada." }, { status: 404 });
    }

    if (workerIdParam && workerIdParam !== "any" && /^\d+$/.test(workerIdParam)) {
      // Solo especialistas de esta clínica
      workerIdNum = (await resolverTrabajador(clinicId, workerIdParam)) ?? undefined;
      if (workerIdNum === undefined) workerIdNum = Number(workerIdParam);
      const workerCal = await getCalendarForWorker(workerIdNum);
      if (workerCal) customCalendarId = workerCal;
    }

    const slots = await getAvailableSlots(date, customCalendarId, workerIdNum, duration, clinicId);

    return NextResponse.json({
      success: true,
      date,
      workerId: workerIdNum,
      duration,
      slots: slots.map((s) => {
        const startTime = s.startIso ? s.startIso.slice(11, 16) : s.timeLabel.split(" ")[0] || "10:00";
        return {
          time: startTime,
          timeLabel: `${startTime} h`,
          timeRange: s.timeLabel,
          available: true,
          startIso: s.startIso,
          endIso: s.endIso,
        };
      }),
    });
  } catch (error: any) {
    console.error("[Slots API] Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Error consultando turnos" },
      { status: 500 }
    );
  }
}
