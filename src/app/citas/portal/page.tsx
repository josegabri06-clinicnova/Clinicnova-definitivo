"use client";

import React, { Suspense, useEffect, useState, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { DateTime } from "luxon";

interface Doctor {
  id: number;
  name: string;
  specialty: string;
  role: string;
  hasCustomCalendar?: boolean;
}

interface Treatment {
  id: string;
  title: string;
  fullTitle: string;
  durationMinutes: number;
  description: string;
}

interface Appointment {
  id: number;
  date: string;
  dateFormatted: string;
  time: string;
  doctor: string;
  treatment: string;
  status: string;
  patientName: string;
  googleCalendarEventId?: string;
}

interface ClinicInfo {
  id: number;
  name: string;
  phone: string;
  address: string;
  city: string;
  schedule: string;
  timezone: string;
}

interface TimeSlot {
  time: string; // HH:mm
  timeLabel: string; // "09:00 h"
  timeRange: string; // "09:00 - 09:30"
  available: boolean;
  startIso?: string;
  endIso?: string;
}

export default function PatientPortalPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0B0F17] flex items-center justify-center p-4">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-2 border-zinc-700 border-t-white rounded-full animate-spin" />
            <p className="text-xs font-medium text-zinc-400">Accediendo a la agenda...</p>
          </div>
        </div>
      }
    >
      <PatientPortalContent />
    </Suspense>
  );
}

function PatientPortalContent() {
  const searchParams = useSearchParams();
  const clinicParam = searchParams.get("clinic") || searchParams.get("c") || "93";
  const phoneParam = searchParams.get("phone") || searchParams.get("p") || "";
  const nameParam = searchParams.get("name") || searchParams.get("n") || "";
  const defaultTabParam = searchParams.get("tab") || (searchParams.get("manage") ? "citas" : "reservar");

  // State
  const [activeTab, setActiveTab] = useState<"reservar" | "citas">(defaultTabParam === "citas" ? "citas" : "reservar");
  const [clinic, setClinic] = useState<ClinicInfo>({
    id: Number(clinicParam) || 93,
    name: "Clínica Dental",
    phone: "",
    address: "",
    city: "",
    schedule: "L-V 09:00-14:30 / 16:00-20:30",
    timezone: "Europe/Madrid",
  });
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [activeAppointments, setActiveAppointments] = useState<Appointment[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);

  // Booking Form State (Single Unified Screen)
  const [patientName, setPatientName] = useState(nameParam);
  const [patientPhone, setPatientPhone] = useState(phoneParam);
  const [selectedTreatment, setSelectedTreatment] = useState<string>("revision");
  const [selectedDoctor, setSelectedDoctor] = useState<string>("any");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [availableSlots, setAvailableSlots] = useState<TimeSlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<string>("");
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState<Appointment | null>(null);
  const [bookingError, setBookingError] = useState("");

  // Manage Modal State (Cancel / Modify)
  const [modifyModalAppt, setModifyModalAppt] = useState<Appointment | null>(null);
  const [modifyDate, setModifyDate] = useState("");
  const [modifySlots, setModifySlots] = useState<TimeSlot[]>([]);
  const [loadingModifySlots, setLoadingModifySlots] = useState(false);
  const [selectedModifySlot, setSelectedModifySlot] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const showToast = (text: string, type: "success" | "error" = "success") => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Next 10 working days for clean neutral date picker
  const workingDays = useMemo(() => {
    const days: Array<{ iso: string; label: string; dayNum: string; monthName: string }> = [];
    const tz = clinic.timezone || "Europe/Madrid";
    let cursor = DateTime.now().setZone(tz);
    // Si ya pasa de las 19:30, empezar desde mañana
    if (cursor.hour >= 20) {
      cursor = cursor.plus({ days: 1 });
    }

    while (days.length < 10) {
      // Días laborables (Lunes a Viernes)
      if (cursor.weekday !== 6 && cursor.weekday !== 7) {
        const rawDay = cursor.setLocale("es").toFormat("ccc");
        const capDay = rawDay.charAt(0).toUpperCase() + rawDay.slice(1);
        days.push({
          iso: cursor.toFormat("yyyy-MM-dd"),
          label: capDay,
          dayNum: cursor.toFormat("d"),
          monthName: cursor.setLocale("es").toFormat("LLL").toUpperCase(),
        });
      }
      cursor = cursor.plus({ days: 1 });
    }
    return days;
  }, [clinic.timezone]);

  // Carga inicial de datos
  const loadPortalData = async () => {
    try {
      setLoadingInitial(true);
      const url = `/api/citas/portal-data?clinic=${clinicParam}&phone=${encodeURIComponent(patientPhone || phoneParam)}`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.success) {
        setClinic(data.clinic);
        setDoctors(data.doctors || []);
        setTreatments(data.treatments || []);
        setActiveAppointments(data.activeAppointments || []);
        if (data.activeAppointments && data.activeAppointments.length > 0 && !searchParams.get("new")) {
          if (defaultTabParam === "citas") {
            setActiveTab("citas");
          }
        }
      }
    } catch (e) {
      console.error("Error cargando portal:", e);
    } finally {
      setLoadingInitial(false);
    }
  };

  useEffect(() => {
    loadPortalData();
  }, [clinicParam]);

  // Selección automática del primer día disponible
  useEffect(() => {
    if (workingDays.length > 0 && !selectedDate) {
      setSelectedDate(workingDays[0].iso);
    }
  }, [workingDays, selectedDate]);

  // Cargar horas reales disponibles cuando cambia la fecha o especialista
  useEffect(() => {
    if (!selectedDate) return;

    async function fetchSlots() {
      try {
        setLoadingSlots(true);
        setSelectedSlot("");
        const selectedTreatObj = treatments.find((t) => t.id === selectedTreatment);
        const duration = selectedTreatObj?.durationMinutes || 30;

        const url = `/api/citas/slots?date=${selectedDate}&clinic=${clinicParam}&workerId=${selectedDoctor}&duration=${duration}`;
        const res = await fetch(url);
        const data = await res.json();
        if (data.success && Array.isArray(data.slots)) {
          setAvailableSlots(data.slots.filter((s: TimeSlot) => s.available));
        } else {
          setAvailableSlots([]);
        }
      } catch (err) {
        console.error("Error cargando turnos:", err);
        setAvailableSlots([]);
      } finally {
        setLoadingSlots(false);
      }
    }

    fetchSlots();
  }, [selectedDate, selectedDoctor, selectedTreatment, clinicParam, treatments]);

  // Confirmar Cita
  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError("");

    if (!patientName.trim()) {
      setBookingError("Introduce tu nombre completo.");
      return;
    }
    if (!patientPhone.trim()) {
      setBookingError("Introduce tu teléfono móvil para enviar el justificante.");
      return;
    }
    if (!selectedDate || !selectedSlot) {
      setBookingError("Selecciona una fecha y hora disponibles.");
      return;
    }

    try {
      setBookingSubmitting(true);
      const treatObj = treatments.find((t) => t.id === selectedTreatment);
      const docObj = doctors.find((d) => String(d.id) === String(selectedDoctor));

      const payload = {
        action: "create",
        pacienteNombre: patientName.trim(),
        telefono: patientPhone.trim(),
        fecha: selectedDate,
        hora: selectedSlot, // "09:00"
        tipo: treatObj ? treatObj.fullTitle : "Consulta General",
        duracion: treatObj ? treatObj.durationMinutes : 30,
        doctor: docObj ? docObj.name : "Cualquier especialista",
        id_trabajador: selectedDoctor !== "any" ? Number(selectedDoctor) : undefined,
        clinicId: clinic.id,
        clinicName: clinic.name,
      };

      const res = await fetch("/api/citas/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "No se pudo confirmar la cita. Inténtalo de nuevo.");
      }

      const confirmedAppt: Appointment = {
        id: data.id_cita || data.cita?.id_cita || Date.now(),
        date: selectedDate,
        dateFormatted: DateTime.fromISO(selectedDate, { zone: clinic.timezone }).setLocale("es").toFormat("EEEE, d 'de' MMMM 'de' yyyy"),
        time: selectedSlot,
        doctor: docObj ? docObj.name : "Especialista asignado",
        treatment: treatObj ? treatObj.fullTitle : "Consulta General",
        status: "Confirmada",
        patientName: patientName.trim(),
      };

      setBookingSuccess(confirmedAppt);
      setActiveAppointments((prev) => [confirmedAppt, ...prev]);
      showToast("Cita registrada y confirmada correctamente.");
    } catch (err: any) {
      setBookingError(err.message || "Error al procesar la reserva.");
    } finally {
      setBookingSubmitting(false);
    }
  };

  // Anular Cita
  const handleCancelAppointment = async (appt: Appointment) => {
    const tz = clinic.timezone || "Europe/Madrid";
    const apptDt = DateTime.fromISO(`${appt.date}T${appt.time}:00`, { zone: tz });
    const nowClinic = DateTime.now().setZone(tz);

    if (apptDt.isValid && apptDt <= nowClinic.plus({ hours: 4 })) {
      alert(`Por política del centro, no es posible anular con menos de 4 horas de antelación desde el portal. Llama directamente a recepción al ${clinic.phone || "la clínica"}.`);
      return;
    }

    if (!confirm(`¿Deseas anular la cita del ${appt.dateFormatted} a las ${appt.time} h?`)) {
      return;
    }

    try {
      setActionLoading(true);
      const res = await fetch("/api/citas/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "cancel",
          id_cita: appt.id,
          clinicId: clinic.id,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "No se pudo anular la cita.");
      }

      setActiveAppointments((prev) => prev.filter((a) => a.id !== appt.id));
      showToast("Tu cita ha sido anulada.");
    } catch (err: any) {
      showToast(err.message || "Error al anular cita", "error");
    } finally {
      setActionLoading(false);
    }
  };

  // Modal de modificación
  const handleOpenModifyModal = (appt: Appointment) => {
    setModifyModalAppt(appt);
    setModifyDate(workingDays[0]?.iso || appt.date);
    setSelectedModifySlot("");
  };

  useEffect(() => {
    if (!modifyModalAppt || !modifyDate) return;

    async function fetchModifySlots() {
      try {
        setLoadingModifySlots(true);
        setSelectedModifySlot("");
        const url = `/api/citas/slots?date=${modifyDate}&clinic=${clinic.id}&duration=30`;
        const res = await fetch(url);
        const data = await res.json();
        if (data.success && Array.isArray(data.slots)) {
          setModifySlots(data.slots.filter((s: TimeSlot) => s.available));
        } else {
          setModifySlots([]);
        }
      } catch (e) {
        setModifySlots([]);
      } finally {
        setLoadingModifySlots(false);
      }
    }

    fetchModifySlots();
  }, [modifyModalAppt, modifyDate, clinic.id]);

  const handleExecuteModify = async () => {
    if (!modifyModalAppt || !modifyDate || !selectedModifySlot) {
      alert("Selecciona un nuevo día y turno.");
      return;
    }

    try {
      setActionLoading(true);
      const res = await fetch("/api/citas/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update",
          id_cita: modifyModalAppt.id,
          fecha: modifyDate,
          hora: selectedModifySlot,
          clinicId: clinic.id,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "No se pudo reprogramar la cita.");
      }

      showToast("Cita reprogramada correctamente.");
      setModifyModalAppt(null);
      loadPortalData();
    } catch (err: any) {
      showToast(err.message || "Error al reprogramar", "error");
    } finally {
      setActionLoading(false);
    }
  };

  if (loadingInitial) {
    return (
      <div className="min-h-screen bg-[#0B0F17] text-zinc-100 flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-zinc-700 border-t-zinc-200 rounded-full animate-spin" />
          <p className="text-xs text-zinc-400 font-medium">Cargando agenda médica...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0F17] text-zinc-100 antialiased selection:bg-zinc-800 selection:text-white">
      {/* Toast Notificación */}
      {toastMessage && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[90%] max-w-sm animate-in fade-in slide-in-from-top-3 duration-200">
          <div
            className={`px-4 py-3 rounded-xl shadow-xl flex items-center gap-2.5 border text-xs font-medium ${
              toastMessage.type === "success"
                ? "bg-zinc-900 text-zinc-100 border-zinc-700"
                : "bg-zinc-900 text-zinc-200 border-red-800"
            }`}
          >
            <span>{toastMessage.type === "success" ? "✓" : "!"}</span>
            <p>{toastMessage.text}</p>
          </div>
        </div>
      )}

      {/* Header Institucional Neutro */}
      <header className="sticky top-0 z-30 bg-[#0B0F17]/95 backdrop-blur-md border-b border-zinc-800/80">
        <div className="max-w-2xl mx-auto px-4 py-3.5 flex items-center justify-between">
          <div>
            <h1 className="text-sm font-semibold text-white tracking-tight flex items-center gap-2">
              {clinic.name}
              <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-zinc-800 text-zinc-400 border border-zinc-700/60 font-medium">
                Citas Oficiales
              </span>
            </h1>
            <p className="text-[11px] text-zinc-400">Portal de Autoservicio del Paciente</p>
          </div>

          {clinic.phone && (
            <a
              href={`tel:${clinic.phone}`}
              className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-300 border border-zinc-800 flex items-center gap-1.5 transition-colors"
            >
              <span>Tel:</span>
              <span>{clinic.phone}</span>
            </a>
          )}
        </div>

        {/* Segmented Control Neutro (Pestañas) */}
        <div className="max-w-2xl mx-auto px-4 pb-2.5">
          <div className="flex bg-zinc-900/90 border border-zinc-800/80 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab("reservar")}
              className={`flex-1 py-1.5 text-xs font-medium rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                activeTab === "reservar"
                  ? "bg-zinc-800 text-white shadow-xs font-semibold"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <span>Reservar Cita</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("citas")}
              className={`flex-1 py-1.5 text-xs font-medium rounded-lg transition-all flex items-center justify-center gap-1.5 relative ${
                activeTab === "citas"
                  ? "bg-zinc-800 text-white shadow-xs font-semibold"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <span>Mis Citas</span>
              {activeAppointments.length > 0 && (
                <span className="w-4 h-4 rounded-full bg-zinc-700 text-zinc-200 text-[10px] font-bold flex items-center justify-center">
                  {activeAppointments.length}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Contenido Principal */}
      <main className="max-w-2xl mx-auto px-4 py-6 pb-20">
        {/* PESTAÑA 1: RESERVAR CITA (PROCESO UNIFICADO EN 1 SOLA PANTALLA) */}
        {activeTab === "reservar" && (
          <div>
            {bookingSuccess ? (
              /* Pantalla de Confirmación Neutra */
              <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 text-center animate-in fade-in duration-200">
                <div className="w-12 h-12 rounded-full bg-zinc-800 text-white text-xl flex items-center justify-center mx-auto mb-3 border border-zinc-700">
                  ✓
                </div>
                <h2 className="text-base font-semibold text-white mb-1">Cita confirmada correctamente</h2>
                <p className="text-xs text-zinc-400 mb-5">
                  El turno ha quedado registrado en la agenda de <strong className="text-zinc-200">{clinic.name}</strong>.
                </p>

                <div className="bg-[#0B0F17] rounded-xl p-4 text-left border border-zinc-800 space-y-2 text-xs mb-5">
                  <div className="flex justify-between items-center py-1 border-b border-zinc-800/80">
                    <span className="text-zinc-400">Paciente:</span>
                    <span className="font-medium text-white">{bookingSuccess.patientName}</span>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-zinc-800/80">
                    <span className="text-zinc-400">Tratamiento:</span>
                    <span className="font-medium text-white">{bookingSuccess.treatment}</span>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-zinc-800/80">
                    <span className="text-zinc-400">Especialista:</span>
                    <span className="font-medium text-white">{bookingSuccess.doctor}</span>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-zinc-800/80">
                    <span className="text-zinc-400">Fecha:</span>
                    <span className="font-medium text-white capitalize">{bookingSuccess.dateFormatted}</span>
                  </div>
                  <div className="flex justify-between items-center py-1">
                    <span className="text-zinc-400">Hora:</span>
                    <span className="font-semibold text-white">{bookingSuccess.time} h</span>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setBookingSuccess(null);
                      setActiveTab("citas");
                    }}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-xs transition-colors"
                  >
                    Ver en Mis Citas
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBookingSuccess(null);
                      setSelectedSlot("");
                    }}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium text-xs border border-zinc-700 transition-colors"
                  >
                    Nueva Reserva
                  </button>
                </div>
              </div>
            ) : (
              /* Formulario Unificado (Una sola pantalla continua) */
              <form onSubmit={handleBookingSubmit} className="space-y-6">
                {bookingError && (
                  <div className="p-3 rounded-xl bg-zinc-900 border border-red-900/60 text-red-300 text-xs flex items-center gap-2">
                    <span>!</span>
                    <p>{bookingError}</p>
                  </div>
                )}

                {/* Paso 1: Tratamiento */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
                      <span className="w-4 h-4 rounded bg-zinc-800 text-zinc-300 text-[10px] font-bold flex items-center justify-center border border-zinc-700">
                        1
                      </span>
                      Motivo o Tratamiento
                    </label>
                    <span className="text-[11px] text-zinc-500">Duración estimada</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {treatments.map((t) => {
                      const isSelected = selectedTreatment === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setSelectedTreatment(t.id)}
                          className={`p-3 rounded-xl text-left border transition-all flex flex-col justify-between ${
                            isSelected
                              ? "bg-zinc-800 border-zinc-500 text-white shadow-xs"
                              : "bg-zinc-900/60 border-zinc-800/80 hover:bg-zinc-800/60 text-zinc-300 hover:border-zinc-700"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2 w-full">
                            <span className="text-xs font-semibold leading-snug">{t.fullTitle}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 border border-zinc-700/60 flex-shrink-0 font-medium">
                              {t.durationMinutes}m
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-400 mt-1 line-clamp-1">{t.description}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Paso 2: Especialista */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
                    <span className="w-4 h-4 rounded bg-zinc-800 text-zinc-300 text-[10px] font-bold flex items-center justify-center border border-zinc-700">
                      2
                    </span>
                    Especialista
                  </label>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedDoctor("any")}
                      className={`p-3 rounded-xl text-left border transition-all ${
                        selectedDoctor === "any"
                          ? "bg-zinc-800 border-zinc-500 text-white shadow-xs"
                          : "bg-zinc-900/60 border-zinc-800/80 hover:bg-zinc-800/60 text-zinc-300 hover:border-zinc-700"
                      }`}
                    >
                      <div className="text-xs font-semibold leading-tight">Primer disponible</div>
                      <div className="text-[10px] text-zinc-400 mt-0.5">Cualquier doctor</div>
                    </button>

                    {doctors.map((doc) => {
                      const isSelected = selectedDoctor === String(doc.id);
                      return (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => setSelectedDoctor(String(doc.id))}
                          className={`p-3 rounded-xl text-left border transition-all ${
                            isSelected
                              ? "bg-zinc-800 border-zinc-500 text-white shadow-xs"
                              : "bg-zinc-900/60 border-zinc-800/80 hover:bg-zinc-800/60 text-zinc-300 hover:border-zinc-700"
                          }`}
                        >
                          <div className="text-xs font-semibold leading-tight truncate">{doc.name}</div>
                          <div className="text-[10px] text-zinc-400 mt-0.5 truncate">{doc.specialty}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Paso 3: Selector de Fecha */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
                    <span className="w-4 h-4 rounded bg-zinc-800 text-zinc-300 text-[10px] font-bold flex items-center justify-center border border-zinc-700">
                      3
                    </span>
                    Fecha
                  </label>

                  <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
                    {workingDays.map((d) => {
                      const isSelected = selectedDate === d.iso;
                      return (
                        <button
                          key={d.iso}
                          type="button"
                          onClick={() => setSelectedDate(d.iso)}
                          className={`flex-shrink-0 w-16 p-2 rounded-xl text-center border transition-all ${
                            isSelected
                              ? "bg-white text-zinc-950 border-white font-bold shadow-xs"
                              : "bg-zinc-900/60 text-zinc-300 border-zinc-800/80 hover:bg-zinc-800/60 hover:border-zinc-700"
                          }`}
                        >
                          <div className={`text-[10px] uppercase font-semibold ${isSelected ? "text-zinc-900" : "text-zinc-500"}`}>
                            {d.label}
                          </div>
                          <div className="text-base font-black my-0.5">{d.dayNum}</div>
                          <div className={`text-[9px] font-medium ${isSelected ? "text-zinc-800" : "text-zinc-400"}`}>
                            {d.monthName}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Paso 4: Horas en Tiempo Real */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
                    <span className="w-4 h-4 rounded bg-zinc-800 text-zinc-300 text-[10px] font-bold flex items-center justify-center border border-zinc-700">
                      4
                    </span>
                    Horas Disponibles
                  </label>

                  {loadingSlots ? (
                    <div className="p-6 rounded-xl bg-zinc-900/40 border border-zinc-800/80 flex flex-col items-center justify-center gap-2">
                      <div className="w-5 h-5 border-2 border-zinc-700 border-t-zinc-300 rounded-full animate-spin" />
                      <p className="text-xs text-zinc-400">Verificando agenda en tiempo real...</p>
                    </div>
                  ) : availableSlots.length === 0 ? (
                    <div className="p-5 rounded-xl bg-zinc-900/40 border border-zinc-800/80 text-center">
                      <p className="text-xs text-zinc-400">
                        No hay turnos libres en este día. Selecciona otra fecha arriba.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                      {availableSlots.map((slot) => {
                        const isSelected = selectedSlot === slot.time;
                        return (
                          <button
                            key={slot.time}
                            type="button"
                            onClick={() => setSelectedSlot(slot.time)}
                            className={`py-2 px-3 rounded-lg text-xs font-medium border transition-all text-center ${
                              isSelected
                                ? "bg-white text-zinc-950 border-white font-bold shadow-xs"
                                : "bg-zinc-900/80 text-zinc-200 border-zinc-800 hover:bg-zinc-800 hover:border-zinc-700"
                            }`}
                          >
                            {slot.timeLabel || `${slot.time} h`}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Paso 5: Datos de Contacto */}
                <div className="space-y-3 pt-3 border-t border-zinc-800/80">
                  <label className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
                    <span className="w-4 h-4 rounded bg-zinc-800 text-zinc-300 text-[10px] font-bold flex items-center justify-center border border-zinc-700">
                      5
                    </span>
                    Datos del Paciente
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <span className="block text-[11px] text-zinc-400 mb-1">Nombre y Apellidos *</span>
                      <input
                        type="text"
                        required
                        value={patientName}
                        onChange={(e) => setPatientName(e.target.value)}
                        placeholder="Ej: Jose Gabriel Pérez"
                        className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-zinc-500 transition-colors placeholder:text-zinc-600"
                      />
                    </div>
                    <div>
                      <span className="block text-[11px] text-zinc-400 mb-1">Teléfono Móvil (WhatsApp) *</span>
                      <input
                        type="tel"
                        required
                        value={patientPhone}
                        onChange={(e) => setPatientPhone(e.target.value)}
                        placeholder="Ej: 639367930"
                        className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-zinc-500 transition-colors placeholder:text-zinc-600"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    Se enviará el recordatorio y justificante a este número de WhatsApp.
                  </p>
                </div>

                {/* Botón de Confirmación */}
                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={bookingSubmitting || !selectedSlot}
                    className={`w-full py-3.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-2 ${
                      selectedSlot && !bookingSubmitting
                        ? "bg-white hover:bg-zinc-200 text-zinc-950 cursor-pointer shadow-sm"
                        : "bg-zinc-800/80 text-zinc-500 border border-zinc-800 cursor-not-allowed"
                    }`}
                  >
                    {bookingSubmitting ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-zinc-950 border-t-transparent rounded-full animate-spin" />
                        <span>Confirmando Reserva...</span>
                      </>
                    ) : (
                      <span>Confirmar Reserva</span>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* PESTAÑA 2: MIS CITAS ACTIVAS */}
        {activeTab === "citas" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-1">
              <div>
                <h2 className="text-sm font-semibold text-white">Citas Programadas</h2>
                <p className="text-[11px] text-zinc-400">Consulta o gestiona tus próximas visitas</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("reservar")}
                className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-xs font-medium transition-colors"
              >
                + Nueva Cita
              </button>
            </div>

            {activeAppointments.length === 0 ? (
              <div className="p-8 rounded-2xl bg-zinc-900/40 border border-zinc-800/80 text-center space-y-3">
                <div className="w-10 h-10 rounded-full bg-zinc-800 text-zinc-400 text-lg flex items-center justify-center mx-auto">
                  📅
                </div>
                <h3 className="text-xs font-semibold text-white">No tienes citas activas</h3>
                <p className="text-xs text-zinc-400 max-w-sm mx-auto">
                  No hemos localizado ninguna consulta activa asociada a tu número en {clinic.name}.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab("reservar")}
                    className="py-2 px-4 rounded-lg bg-white text-zinc-950 font-semibold text-xs hover:bg-zinc-200 transition-colors"
                  >
                    Reservar Cita
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeAppointments.map((appt) => (
                  <div
                    key={appt.id}
                    className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 hover:border-zinc-700 transition-all space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="inline-block px-2 py-0.5 rounded text-[10px] font-medium bg-zinc-800 text-zinc-300 border border-zinc-700 mb-1">
                          ● {appt.status}
                        </span>
                        <h4 className="text-xs font-semibold text-white">{appt.treatment}</h4>
                        <p className="text-[11px] text-zinc-400">{appt.doctor}</p>
                      </div>

                      <div className="text-right">
                        <div className="text-sm font-bold text-white">{appt.time} h</div>
                        <div className="text-[11px] text-zinc-400 capitalize">{appt.dateFormatted}</div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-zinc-800/80 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenModifyModal(appt)}
                        disabled={actionLoading}
                        className="flex-1 py-1.5 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 border border-zinc-700 transition-colors"
                      >
                        Modificar Fecha
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancelAppointment(appt)}
                        disabled={actionLoading}
                        className="py-1.5 px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-red-400 border border-red-950 transition-colors"
                      >
                        Anular
                      </button>
                      <a
                        href={`https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
                          `Cita en ${clinic.name} - ${appt.treatment}`
                        )}&dates=${appt.date.replace(/-/g, "")}T${appt.time.replace(/:/g, "")}00Z/${appt.date.replace(/-/g, "")}T${appt.time.replace(/:/g, "")}00Z&details=${encodeURIComponent(
                          `Cita médica en ${clinic.name} con ${appt.doctor}.`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="py-1.5 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-400 border border-zinc-700 transition-colors"
                        title="Añadir a Google Calendar"
                      >
                        Calendar
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Modal Reprogramar Fecha */}
      {modifyModalAppt && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md bg-[#0F1420] border-t sm:border border-zinc-800 rounded-t-2xl sm:rounded-2xl p-5 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <div>
                <h3 className="text-xs font-semibold text-white">Reprogramar Consulta</h3>
                <p className="text-[11px] text-zinc-400">{modifyModalAppt.treatment} · {modifyModalAppt.doctor}</p>
              </div>
              <button
                type="button"
                onClick={() => setModifyModalAppt(null)}
                className="w-7 h-7 rounded-lg bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center text-xs"
              >
                ✕
              </button>
            </div>

            <div>
              <span className="block text-xs font-semibold text-zinc-300 mb-1.5">Selecciona Nuevo Día</span>
              <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
                {workingDays.map((d) => {
                  const isSelected = modifyDate === d.iso;
                  return (
                    <button
                      key={d.iso}
                      type="button"
                      onClick={() => setModifyDate(d.iso)}
                      className={`flex-shrink-0 w-14 p-2 rounded-lg text-center border transition-all ${
                        isSelected
                          ? "bg-white text-zinc-950 border-white font-bold"
                          : "bg-zinc-900 text-zinc-300 border-zinc-800 hover:bg-zinc-800"
                      }`}
                    >
                      <div className="text-[9px] uppercase font-semibold">{d.label}</div>
                      <div className="text-sm font-black">{d.dayNum}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-zinc-300 mb-1.5">Selecciona Nueva Hora</span>
              {loadingModifySlots ? (
                <div className="p-4 text-center text-xs text-zinc-400">Consultando agenda...</div>
              ) : modifySlots.length === 0 ? (
                <div className="p-3 rounded-lg bg-zinc-900 text-center text-xs text-zinc-400">
                  Sin turnos libres en este día. Selecciona otra fecha.
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {modifySlots.map((slot) => {
                    const isSelected = selectedModifySlot === slot.time;
                    return (
                      <button
                        key={slot.time}
                        type="button"
                        onClick={() => setSelectedModifySlot(slot.time)}
                        className={`py-2 px-3 rounded-lg text-xs font-medium border transition-all text-center ${
                          isSelected
                            ? "bg-white text-zinc-950 border-white font-bold shadow-xs"
                            : "bg-zinc-900 text-zinc-200 border-zinc-800 hover:bg-zinc-800"
                        }`}
                      >
                        {slot.timeLabel || `${slot.time} h`}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setModifyModalAppt(null)}
                className="flex-1 py-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleExecuteModify}
                disabled={actionLoading || !selectedModifySlot}
                className={`flex-1 py-2.5 rounded-lg text-xs font-bold transition-all ${
                  selectedModifySlot && !actionLoading
                    ? "bg-white hover:bg-zinc-200 text-zinc-950 cursor-pointer"
                    : "bg-zinc-800 text-zinc-600 cursor-not-allowed"
                }`}
              >
                {actionLoading ? "Guardando..." : "Confirmar Cambio"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
