import type { MetadataRoute } from 'next';

const ICON_VERSION = 'v=20261227';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/admin/dashboard',
    name: 'ClinicNova | Software Clínico & Asistente IA',
    short_name: 'ClinicNova',
    description: 'Plataforma médica de gestión clínica, agenda y automatización de WhatsApp 24/7.',
    start_url: '/admin/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#FFFFFF',
    theme_color: '#FFFFFF',
    lang: 'es',
    categories: ['medical', 'business', 'productivity'],
    icons: [
      {
        src: `/icons/icon-192x192.png?${ICON_VERSION}`,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `/icons/icon-256x256.png?${ICON_VERSION}`,
        sizes: '256x256',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `/icons/icon-512x512.png?${ICON_VERSION}`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `/icons/clinicnova-icon.svg?${ICON_VERSION}`,
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
      {
        src: `/icons/icon-maskable-192x192.png?${ICON_VERSION}`,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: `/icons/icon-maskable-512x512.png?${ICON_VERSION}`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'Agenda de Citas',
        short_name: 'Citas',
        description: 'Ver y gestionar citas en tiempo real',
        url: '/admin/citas',
        icons: [{ src: `/icons/icon-192x192.png?${ICON_VERSION}`, sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Dashboard',
        short_name: 'Inicio',
        description: 'Resumen general de la clínica',
        url: '/admin/dashboard',
        icons: [{ src: `/icons/icon-192x192.png?${ICON_VERSION}`, sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Pacientes',
        short_name: 'Pacientes',
        description: 'Directorio de pacientes',
        url: '/admin/pacientes',
        icons: [{ src: `/icons/icon-192x192.png?${ICON_VERSION}`, sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Facturas',
        short_name: 'Facturas',
        description: 'Facturación y cobros',
        url: '/admin/facturas',
        icons: [{ src: `/icons/icon-192x192.png?${ICON_VERSION}`, sizes: '192x192', type: 'image/png' }],
      },
    ],
  };
}
