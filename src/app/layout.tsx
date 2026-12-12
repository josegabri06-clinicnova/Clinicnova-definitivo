import type { Metadata, Viewport } from "next";
import "./globals.css";
// Iconos y tipografía servidos desde nuestro propio dominio: la web no envía la IP del visitante
// a Google Fonts ni a jsDelivr (transferencias de datos sin base legitimadora).
import "remixicon/fonts/remixicon.css";
import { Inter } from "next/font/google";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });

const siteUrl = "https://clinic-nova.com";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "ClinicNova | Software Clínico & Asistente IA para WhatsApp 24/7",
    template: "%s | ClinicNova",
  },
  description:
    "Automatiza la captación de citas, recordatorios interactivos y rescate de cancelaciones por WhatsApp 24/7 en tu clínica médica, dental o estética con WhatsApp Business.",
  applicationName: "ClinicNova",
  authors: [{ name: "ClinicNova Technologies", url: siteUrl }],
  creator: "ClinicNova",
  publisher: "ClinicNova",
  keywords: [
    "software clinica dental",
    "software para clinicas privadas",
    "whatsapp automatizado clinica",
    "gestion de citas clinica",
    "recordatorios citas whatsapp",
    "asistente ia clinica medica",
    "software medicina estetica",
    "cancelaciones citas medicas",
    "meta cloud api whatsapp clinica",
  ],
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "ClinicNova",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-32x32.png?v=20261012_orig", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png?v=20261012_orig", sizes: "16x16", type: "image/png" },
      { url: "/favicon.ico?v=20261012_orig", sizes: "any" },
    ],
    shortcut: ["/favicon.ico?v=20261012_orig"],
    apple: [
      { url: "/apple-touch-icon.png?v=20261012_orig", sizes: "180x180", type: "image/png" },
      { url: "/icons/apple-touch-icon.png?v=20261012_orig", sizes: "180x180", type: "image/png" },
    ],
  },
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  userScalable: false,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const organizationSchema = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${siteUrl}/#organization`,
    name: "ClinicNova",
    url: siteUrl,
    logo: `${siteUrl}/original-icon.png`,
    description:
      "Software de gestión médica con IA para clínicas dentales, estéticas y médicas. WhatsApp Business y Google Calendar.",
    address: {
      "@type": "PostalAddress",
      addressCountry: "ES",
    },
    contactPoint: [
      {
        "@type": "ContactPoint",
        contactType: "customer support",
        availableLanguage: ["es"],
      },
    ],
  };

  return (
    <html lang="es" className={`${inter.variable} h-full antialiased scroll-smooth`}>
      <head>
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png?v=20261012_orig" />
        <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png?v=20261012_orig" />
        <link rel="shortcut icon" href="/favicon.ico?v=20261012_orig" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=20261012_orig" />
        <link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png?v=20261012_orig" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="ClinicNova" />
        <meta name="mobile-web-app-capable" content="yes" />
        {/* Datos Estructurados JSON-LD Inmediatos para Googlebot, Bingbot e IAs */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }}
        />
        {/* El SDK de Meta ya no se carga en todas las páginas: lo pide bajo demanda el botón de
            conexión de WhatsApp del panel (MetaConnectButton), sin cookies ni medición en la web pública. */}
      </head>
      <body className="min-h-full flex flex-col bg-black text-neutral-100 font-sans antialiased selection:bg-blue-600 selection:text-white">
        {children}
      </body>
    </html>
  );
}
