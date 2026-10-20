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
  time: string;
  available: boolean;
  startIso?: string;
  endIso?: string;
}

export default function PatientPortalPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#070B12] flex items-center justify-center p-4">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-4 border-cyan-500/20 border-t-cyan-500 rounded-full animate-spin" />
            <p className="text-sm font-medium text-slate-400">Cargando Portal del Paciente...</p>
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
    name: "Clinica Dental",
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

  // Next 10 working days for date picker
  const workingDays = useMemo(() => {
    const days: Array<{ iso: string; label: string; dayNum: string; monthName: string }> = [];
    const tz = clinic.timezone || "Europe/Madrid";
    let cursor = DateTime.now().setZone(tz);
    // If after 19:30, start tomorrow
    if (cursor.hour >= 20) {
      cursor = cursor.plus({ days: 1 });
    }

    while (days.length < 10) {
      // Skip weekends (Saturday = 6, Sunday = 7)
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

  // Load Initial Data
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
          // Si el paciente tiene citas activas y no especificó "new", mostrar "Mis Citas" o mantener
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

  // Auto-select first available date once loaded
  useEffect(() => {
    if (workingDays.length > 0 && !selectedDate) {
      setSelectedDate(workingDays[0].iso);
    }
  }, [workingDays, selectedDate]);

  // Load available slots whenever selectedDate or selectedDoctor changes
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

  // Handle Booking Submit
  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError("");

    if (!patientName.trim()) {
      setBookingError("Por favor introduce tu nombre completo.");
      return;
    }
    if (!patientPhone.trim()) {
      setBookingError("Por favor introduce tu número de WhatsApp para confirmar tu cita.");
      return;
    }
    if (!selectedDate || !selectedSlot) {
      setBookingError("Por favor selecciona un día y una hora disponibles.");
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
        hora: selectedSlot,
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
        throw new Error(data.error || "No se pudo confirmar la cita. Por favor intenta de nuevo.");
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
      showToast("¡Cita reservada y confirmada con éxito!");
    } catch (err: any) {
      setBookingError(err.message || "Error al procesar la reserva.");
    } finally {
      setBookingSubmitting(false);
    }
  };

  // Handle Cancel Appointment
  const handleCancelAppointment = async (appt: Appointment) => {
    // Verificar política de 4 horas
    const tz = clinic.timezone || "Europe/Madrid";
    const apptDt = DateTime.fromISO(`${appt.date}T${appt.time}:00`, { zone: tz });
    const nowClinic = DateTime.now().setZone(tz);

    if (apptDt.isValid && apptDt <= nowClinic.plus({ hours: 4 })) {
      alert(`Por política del centro, no es posible anular citas con menos de 4 horas de antelación desde el portal. Por favor, llama directamente a recepción al ${clinic.phone || "la clínica"}.`);
      return;
    }

    if (!confirm(`¿Confirmas que deseas anular tu cita del ${appt.dateFormatted} a las ${appt.time} h?`)) {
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
      showToast("Tu cita ha sido anulada con éxito.");
    } catch (err: any) {
      showToast(err.message || "Error al anular cita", "error");
    } finally {
      setActionLoading(false);
    }
  };

  // Open Modify Modal
  const handleOpenModifyModal = (appt: Appointment) => {
    setModifyModalAppt(appt);
    setModifyDate(workingDays[0]?.iso || appt.date);
    setSelectedModifySlot("");
  };

  // Load slots for Modify Modal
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

  // Execute Modify / Reschedule
  const handleExecuteModify = async () => {
    if (!modifyModalAppt || !modifyDate || !selectedModifySlot) {
      alert("Por favor selecciona un nuevo día y turno.");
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

      showToast("¡Cita reprogramada con éxito!");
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
      <div className="min-h-screen bg-[#070B12] text-white flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-cyan-500/20 border-t-cyan-500 rounded-full animate-spin" />
          <p className="text-slate-400 font-medium tracking-wide">Cargando agenda de {clinic.name}...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#070B12] text-slate-100 antialiased selection:bg-cyan-500 selection:text-white">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[90%] max-w-md animate-in fade-in slide-in-from-top-4 duration-300">
          <div
            className={`p-4 rounded-2xl shadow-2xl flex items-center gap-3 backdrop-blur-xl border ${
              toastMessage.type === "success"
                ? "bg-emerald-950/90 text-emerald-200 border-emerald-500/30"
                : "bg-red-950/90 text-red-200 border-red-500/30"
            }`}
          >
            <span className="text-xl">{toastMessage.type === "success" ? "✅" : "⚠️"}</span>
            <p className="text-sm font-medium">{toastMessage.text}</p>
          </div>
        </div>
      )}

      {/* Header Personalizado con Branding de la Clínica */}
      <header className="sticky top-0 z-30 bg-[#0B111D]/80 backdrop-blur-xl border-b border-white/5">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center text-xl shadow-lg shadow-cyan-500/20">
              🦷
            </div>
            <div>
              <h1 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                {clinic.name}
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                  Oficial
                </span>
              </h1>
              <p className="text-xs text-slate-400">Portal del Paciente · Citas Online</p>
            </div>
          </div>

          {clinic.phone && (
            <a
              href={`tel:${clinic.phone}`}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-300 border border-white/10 flex items-center gap-1.5 transition-all"
            >
              📞 {clinic.phone}
            </a>
          )}
        </div>

        {/* Tab Navigation */}
        <div className="max-w-2xl mx-auto px-4 pt-1 flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("reservar")}
            className={`flex-1 py-2.5 text-xs font-semibold rounded-t-xl transition-all border-b-2 flex items-center justify-center gap-2 ${
              activeTab === "reservar"
                ? "text-cyan-400 border-cyan-500 bg-cyan-500/5"
                : "text-slate-400 border-transparent hover:text-slate-200"
            }`}
          >
            <span>📅</span> Reservar Cita
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("citas")}
            className={`flex-1 py-2.5 text-xs font-semibold rounded-t-xl transition-all border-b-2 flex items-center justify-center gap-2 relative ${
              activeTab === "citas"
                ? "text-cyan-400 border-cyan-500 bg-cyan-500/5"
                : "text-slate-400 border-transparent hover:text-slate-200"
            }`}
          >
            <span>📋</span> Mis Citas Activas
            {activeAppointments.length > 0 && (
              <span className="w-5 h-5 rounded-full bg-cyan-500 text-slate-950 text-[10px] font-black flex items-center justify-center">
                {activeAppointments.length}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-2xl mx-auto px-4 py-6 pb-24">
        {/* TAB 1: RESERVAR CITA (PROCESO UNIFICADO EN UNA SOLA PANTALLA) */}
        {activeTab === "reservar" && (
          <div>
            {bookingSuccess ? (
              /* Success Screen */
              <div className="p-6 rounded-3xl bg-gradient-to-b from-cyan-950/40 to-[#0F172A] border border-cyan-500/30 text-center animate-in zoom-in-95 duration-300">
                <div className="w-16 h-16 rounded-full bg-cyan-500/20 text-cyan-400 text-3xl flex items-center justify-center mx-auto mb-4 border border-cyan-500/40">
                  🎉
                </div>
                <h2 className="text-xl font-bold text-white mb-2">¡Cita confirmada con éxito!</h2>
                <p className="text-xs text-slate-400 mb-6">
                  Tu turno ha quedado bloqueado en la agenda oficial de <strong className="text-cyan-400">{clinic.name}</strong>.
                </p>

                <div className="bg-black/30 rounded-2xl p-4 text-left border border-white/5 space-y-2.5 text-xs mb-6">
                  <div className="flex justify-between items-center py-1 border-b border-white/5">
                    <span className="text-slate-400">👤 Paciente:</span>
                    <span className="font-semibold text-white">{bookingSuccess.patientName}</span>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-white/5">
                    <span className="text-slate-400">🦷 Tratamiento:</span>
                    <span className="font-semibold text-cyan-300">{bookingSuccess.treatment}</span>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-white/5">
                    <span className="text-slate-400">👨‍⚕️ Especialista:</span>
                    <span className="font-semibold text-white">{bookingSuccess.doctor}</span>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-white/5">
                    <span className="text-slate-400">📅 Fecha:</span>
                    <span className="font-semibold text-white capitalize">{bookingSuccess.dateFormatted}</span>
                  </div>
                  <div className="flex justify-between items-center py-1">
                    <span className="text-slate-400">⏰ Hora:</span>
                    <span className="font-semibold text-emerald-400 text-sm">{bookingSuccess.time} h</span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setBookingSuccess(null);
                      setActiveTab("citas");
                    }}
                    className="flex-1 py-3 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs shadow-lg shadow-cyan-500/20 transition-all"
                  >
                    Ver en Mis Citas
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBookingSuccess(null);
                      setSelectedSlot("");
                    }}
                    className="flex-1 py-3 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 font-semibold text-xs border border-white/10 transition-all"
                  >
                    Reservar Otra Cita
                  </button>
                </div>
              </div>
            ) : (
              /* Booking Form (All in one unified view) */
              <form onSubmit={handleBookingSubmit} className="space-y-6">
                {bookingError && (
                  <div className="p-3.5 rounded-2xl bg-red-950/60 border border-red-500/30 text-red-200 text-xs flex items-center gap-2">
                    <span>⚠️</span>
                    <p>{bookingError}</p>
                  </div>
                )}

                {/* Paso 1: Tratamiento Dental */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-md bg-cyan-500/10 flex items-center justify-center text-[10px] text-cyan-400 font-black">
                        1
                      </span>
                      Tratamiento o Motivo
                    </label>
                    <span className="text-[11px] text-slate-400">Duración estimada</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {treatments.map((t) => {
                      const isSelected = selectedTreatment === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setSelectedTreatment(t.id)}
                          className={`p-3 rounded-2xl text-left border transition-all flex flex-col justify-between ${
                            isSelected
                              ? "bg-cyan-500/10 border-cyan-500 shadow-md shadow-cyan-500/10"
                              : "bg-[#0E1524] border-white/5 hover:border-white/15 hover:bg-[#121B2E]"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-bold text-white leading-snug">{t.fullTitle}</span>
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                                isSelected ? "bg-cyan-500 text-slate-950" : "bg-white/5 text-slate-400"
                              }`}
                            >
                              {t.durationMinutes}m
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">{t.description}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Paso 2: Especialista */}
                <div className="space-y-2.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-cyan-500/10 flex items-center justify-center text-[10px] text-cyan-400 font-black">
                      2
                    </span>
                    Especialista
                  </label>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {/* Opción Primer Hueco Libre */}
                    <button
                      type="button"
                      onClick={() => setSelectedDoctor("any")}
                      className={`p-3 rounded-2xl text-left border transition-all ${
                        selectedDoctor === "any"
                          ? "bg-cyan-500/10 border-cyan-500 text-white shadow-md shadow-cyan-500/10"
                          : "bg-[#0E1524] border-white/5 text-slate-300 hover:border-white/15"
                      }`}
                    >
                      <div className="text-base mb-1">⚡</div>
                      <div className="text-xs font-bold leading-tight">Primer hueco libre</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">Cualquier doctor</div>
                    </button>

                    {/* Doctores Reales de la Clínica */}
                    {doctors.map((doc) => {
                      const isSelected = selectedDoctor === String(doc.id);
                      return (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => setSelectedDoctor(String(doc.id))}
                          className={`p-3 rounded-2xl text-left border transition-all ${
                            isSelected
                              ? "bg-cyan-500/10 border-cyan-500 text-white shadow-md shadow-cyan-500/10"
                              : "bg-[#0E1524] border-white/5 text-slate-300 hover:border-white/15"
                          }`}
                        >
                          <div className="text-base mb-1">👨‍⚕️</div>
                          <div className="text-xs font-bold leading-tight truncate">{doc.name}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5 truncate">{doc.specialty}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Paso 3: Selector de Fecha */}
                <div className="space-y-2.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-cyan-500/10 flex items-center justify-center text-[10px] text-cyan-400 font-black">
                      3
                    </span>
                    Fecha de la Cita
                  </label>

                  <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-none">
                    {workingDays.map((d) => {
                      const isSelected = selectedDate === d.iso;
                      return (
                        <button
                          key={d.iso}
                          type="button"
                          onClick={() => setSelectedDate(d.iso)}
                          className={`flex-shrink-0 w-16 p-2.5 rounded-2xl text-center border transition-all ${
                            isSelected
                              ? "bg-cyan-500 text-slate-950 border-cyan-400 shadow-lg shadow-cyan-500/25 font-bold"
                              : "bg-[#0E1524] text-slate-300 border-white/5 hover:border-white/15"
                          }`}
                        >
                          <div className={`text-[10px] uppercase font-semibold ${isSelected ? "text-slate-900" : "text-slate-400"}`}>
                            {d.label}
                          </div>
                          <div className="text-lg font-black my-0.5">{d.dayNum}</div>
                          <div className={`text-[9px] font-bold ${isSelected ? "text-slate-900" : "text-cyan-400"}`}>
                            {d.monthName}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Paso 4: Horas en Tiempo Real (Google Calendar) */}
                <div className="space-y-2.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-cyan-500/10 flex items-center justify-center text-[10px] text-cyan-400 font-black">
                      4
                    </span>
                    Horas Disponibles
                  </label>

                  {loadingSlots ? (
                    <div className="p-8 rounded-2xl bg-[#0E1524] border border-white/5 flex flex-col items-center justify-center gap-2">
                      <div className="w-6 h-6 border-2 border-cyan-500/20 border-t-cyan-500 rounded-full animate-spin" />
                      <p className="text-xs text-slate-400">Consultando agenda en tiempo real...</p>
                    </div>
                  ) : availableSlots.length === 0 ? (
                    <div className="p-6 rounded-2xl bg-[#0E1524] border border-white/5 text-center">
                      <p className="text-xs text-slate-400">
                        No hay turnos disponibles para este día o especialista. Selecciona otra fecha arriba.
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
                            className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-all text-center ${
                              isSelected
                                ? "bg-cyan-500 text-slate-950 border-cyan-400 shadow-md shadow-cyan-500/20 scale-[1.02]"
                                : "bg-[#0E1524] text-slate-200 border-white/5 hover:border-white/20 hover:bg-[#131C30]"
                            }`}
                          >
                            {slot.time} h
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Paso 5: Datos del Paciente */}
                <div className="space-y-3 pt-2 border-t border-white/5">
                  <label className="text-xs font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-cyan-500/10 flex items-center justify-center text-[10px] text-cyan-400 font-black">
                      5
                    </span>
                    Tus Datos de Contacto
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <span className="block text-[11px] text-slate-400 mb-1">Nombre y Apellidos *</span>
                      <input
                        type="text"
                        required
                        value={patientName}
                        onChange={(e) => setPatientName(e.target.value)}
                        placeholder="Ej: Jose Gabriel Pérez"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#0E1524] border border-white/10 text-xs text-white focus:outline-none focus:border-cyan-500 transition-all placeholder:text-slate-600"
                      />
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-400 mb-1">Teléfono Móvil (WhatsApp) *</span>
                      <input
                        type="tel"
                        required
                        value={patientPhone}
                        onChange={(e) => setPatientPhone(e.target.value)}
                        placeholder="Ej: 639367930"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#0E1524] border border-white/10 text-xs text-white focus:outline-none focus:border-cyan-500 transition-all placeholder:text-slate-600"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 flex items-center gap-1">
                    <span>💬</span> Te enviaremos la confirmación oficial y el recordatorio a este WhatsApp.
                  </p>
                </div>

                {/* Botón de Confirmación Principal */}
                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={bookingSubmitting || !selectedSlot}
                    className={`w-full py-4 rounded-2xl text-xs font-extrabold uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-xl ${
                      selectedSlot && !bookingSubmitting
                        ? "bg-gradient-to-r from-cyan-500 to-blue-600 text-slate-950 hover:brightness-110 shadow-cyan-500/25 cursor-pointer"
                        : "bg-slate-800 text-slate-400 cursor-not-allowed border border-white/5"
                    }`}
                  >
                    {bookingSubmitting ? (
                      <>
                        <div className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                        <span>Confirmando Cita en Agenda...</span>
                      </>
                    ) : (
                      <>
                        <span>Confirmar Reserva Ahora</span>
                        <span>✨</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* TAB 2: MIS CITAS ACTIVAS (GESTIÓN MULTICITA EN 1 CLIC) */}
        {activeTab === "citas" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-white">Tus Citas Programadas</h2>
                <p className="text-xs text-slate-400">Modifica o anula tu consulta fácilmente en tiempo real</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("reservar")}
                className="px-3 py-1.5 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 border border-cyan-500/20 text-xs font-semibold flex items-center gap-1 transition-all"
              >
                <span>➕</span> Nueva Cita
              </button>
            </div>

            {activeAppointments.length === 0 ? (
              <div className="p-8 rounded-3xl bg-[#0E1524] border border-white/5 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-white/5 flex items-center justify-center text-2xl mx-auto">
                  📅
                </div>
                <h3 className="text-sm font-bold text-white">No tienes citas activas próximas</h3>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  No hemos localizado ninguna consulta activa asociada a tu número de WhatsApp en {clinic.name}.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab("reservar")}
                    className="py-2.5 px-5 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs shadow-lg shadow-cyan-500/20 transition-all hover:bg-cyan-400"
                  >
                    Reservar Mi Primera Cita
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {activeAppointments.map((appt) => (
                  <div
                    key={appt.id}
                    className="p-4 rounded-2xl bg-[#0E1524] border border-white/5 hover:border-white/10 transition-all space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 mb-1">
                          ● {appt.status}
                        </span>
                        <h4 className="text-sm font-bold text-white">{appt.treatment}</h4>
                        <p className="text-xs text-slate-400">👨‍⚕️ {appt.doctor}</p>
                      </div>

                      <div className="text-right">
                        <div className="text-sm font-black text-cyan-400">{appt.time} h</div>
                        <div className="text-[11px] text-slate-400 capitalize">{appt.dateFormatted}</div>
                      </div>
                    </div>

                    {/* Botones de Acción de Cita */}
                    <div className="pt-2 border-t border-white/5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenModifyModal(appt)}
                        disabled={actionLoading}
                        className="flex-1 min-w-[120px] py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 border border-white/10 flex items-center justify-center gap-1.5 transition-all"
                      >
                        <span>✏️</span> Modificar Fecha
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancelAppointment(appt)}
                        disabled={actionLoading}
                        className="py-2 px-3 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-xs font-semibold text-red-400 border border-red-500/20 flex items-center justify-center gap-1.5 transition-all"
                      >
                        <span>🗑️</span> Anular
                      </button>
                      <a
                        href={`https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
                          `Cita en ${clinic.name} - ${appt.treatment}`
                        )}&dates=${appt.date.replace(/-/g, "")}T${appt.time.replace(/:/g, "")}00Z/${appt.date.replace(/-/g, "")}T${appt.time.replace(/:/g, "")}00Z&details=${encodeURIComponent(
                          `Cita dental confirmada en ${clinic.name} con ${appt.doctor}.`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-400 border border-white/10 flex items-center justify-center gap-1 transition-all"
                        title="Añadir a Google Calendar"
                      >
                        <span>📅</span>
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Modal Reprogramar / Modificar Fecha */}
      {modifyModalAppt && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-lg bg-[#0E1524] border-t sm:border border-white/10 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-white/5">
              <div>
                <h3 className="text-sm font-bold text-white">Modificar Fecha de Cita</h3>
                <p className="text-xs text-slate-400">{modifyModalAppt.treatment} · {modifyModalAppt.doctor}</p>
              </div>
              <button
                type="button"
                onClick={() => setModifyModalAppt(null)}
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 text-slate-400 flex items-center justify-center text-sm"
              >
                ✕
              </button>
            </div>

            {/* Días */}
            <div>
              <span className="block text-xs font-bold text-cyan-400 mb-2">Selecciona Nuevo Día</span>
              <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-none">
                {workingDays.map((d) => {
                  const isSelected = modifyDate === d.iso;
                  return (
                    <button
                      key={d.iso}
                      type="button"
                      onClick={() => setModifyDate(d.iso)}
                      className={`flex-shrink-0 w-14 p-2 rounded-xl text-center border transition-all ${
                        isSelected
                          ? "bg-cyan-500 text-slate-950 border-cyan-400 font-bold"
                          : "bg-black/30 text-slate-300 border-white/5 hover:border-white/15"
                      }`}
                    >
                      <div className="text-[9px] uppercase font-semibold">{d.label}</div>
                      <div className="text-base font-black">{d.dayNum}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Turnos */}
            <div>
              <span className="block text-xs font-bold text-cyan-400 mb-2">Selecciona Nueva Hora</span>
              {loadingModifySlots ? (
                <div className="p-6 text-center text-xs text-slate-400">Consultando turnos...</div>
              ) : modifySlots.length === 0 ? (
                <div className="p-4 rounded-xl bg-black/20 text-center text-xs text-slate-400">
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
                        className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all text-center ${
                          isSelected
                            ? "bg-cyan-500 text-slate-950 border-cyan-400 shadow-md shadow-cyan-500/20"
                            : "bg-black/30 text-slate-200 border-white/5 hover:border-white/15"
                        }`}
                      >
                        {slot.time} h
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Acciones */}
            <div className="pt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setModifyModalAppt(null)}
                className="flex-1 py-3 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleExecuteModify}
                disabled={actionLoading || !selectedModifySlot}
                className={`flex-1 py-3 rounded-xl text-xs font-bold transition-all ${
                  selectedModifySlot && !actionLoading
                    ? "bg-cyan-500 hover:bg-cyan-400 text-slate-950"
                    : "bg-slate-800 text-slate-500 cursor-not-allowed"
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
