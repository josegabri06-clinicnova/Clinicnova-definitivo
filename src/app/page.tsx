import type { Metadata } from "next";
import ClientHome from "./ClientHome";

export const metadata: Metadata = {
  title: "ClinicNova | Software Clínico & Asistente IA para WhatsApp 24/7",
  description:
    "Automatiza la captación de citas, recordatorios interactivos y rescate de cancelaciones por WhatsApp 24/7 en tu clínica dental, estética o médica.",
  alternates: {
    canonical: "https://clinic-nova.com",
  },
  openGraph: {
    title: "ClinicNova | Software Clínico & Asistente IA para WhatsApp 24/7",
    description:
      "Automatiza citas y recordatorios en tu clínica médica, dental o estética con WhatsApp Business.",
    url: "https://clinic-nova.com",
    siteName: "ClinicNova",
    type: "website",
  },
};

export default function Page() {
  return (
    <>
      {/* Contenido semántico SSR para indexación de Google e IAs */}
      <section className="sr-only">
        <h1>ClinicNova: Software de Gestión para Clínicas Privadas con IA y WhatsApp</h1>
        <p>
          Automatiza la captación de citas médicas, recordatorios interactivos anti-ausencias y
          rescate de cancelaciones 24/7 con integración oficial de Meta Cloud API y Google Calendar.
        </p>
        <h2>Especialidades Médicas</h2>
        <p>Clínicas Dentales, Medicina Estética, Policlínicas y Centros de Fisioterapia.</p>
        <h2>Tarifas</h2>
        <p>Esencial: 190 €/mes + 290 € de alta (1 sede, hasta 2 profesionales). Clínica: 290 €/mes + 490 € de alta (1 sede, hasta 6 profesionales). Grupo: 220 € por sede al mes + 390 € de alta por sede, desde 3 sedes (190 € por sede a partir de 6). Precios sin IVA y sin permanencia.</p>
      </section>

      {/* Aplicación Interactiva en Cliente */}
      <ClientHome />
    </>
  );
}
