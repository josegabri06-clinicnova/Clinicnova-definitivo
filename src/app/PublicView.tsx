'use client';

import dynamic from 'next/dynamic';
import type { PagePath } from '@/lib/public-pages';
import { Route, Routes } from 'react-router-dom';

const views = {
  '/clinicas-dentales': dynamic(() => import('@/views/clinicas-dentales/page')),
  '/clinicas-esteticas': dynamic(() => import('@/views/clinicas-esteticas/page')),
  '/clinicas-medicas': dynamic(() => import('@/views/clinicas-medicas/page')),
  '/demo': dynamic(() => import('@/views/demo/page')),
  '/prueba-whatsapp': dynamic(() => import('@/views/prueba-whatsapp/page')),
  '/blog': dynamic(() => import('@/views/blog/page')),
  '/politica-de-privacidad': dynamic(() => import('@/views/privacy-policy/page')),
  '/aviso-legal': dynamic(() => import('@/views/legal-notice/page')),
  '/politica-de-cookies': dynamic(() => import('@/views/cookie-policy/page')),
  '/terminos-de-uso': dynamic(() => import('@/views/terminos-de-uso/page')),
  '/contrato-encargado-tratamiento': dynamic(() => import('@/views/legal/contrato-encargado/page')),
  '/subencargados': dynamic(() => import('@/views/legal/subencargados/page')),
  '/privacidad-pacientes': dynamic(() => import('@/views/legal/privacidad-pacientes/page')),
} satisfies Record<Exclude<PagePath, '/'>, React.ComponentType>;

const Detail = dynamic(() => import('@/views/blog/detail/page'));

export default function PublicView({ path }: { path: string }) {
  if (path.startsWith('/blog/')) {
    return <Routes><Route path="/blog/:slug" element={<Detail />} /></Routes>;
  }
  const View = views[path as keyof typeof views];
  return <View />;
}
