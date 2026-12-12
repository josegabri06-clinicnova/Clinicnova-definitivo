'use client';

import { createPath, Router, type Navigator, type To } from 'react-router-dom';
import CookieConsent from '@/components/legal/CookieConsent';

// Una navegación pública carga el documento de Next con su código HTTP y sus metadatos.
// El panel conserva su propio BrowserRouter y la sesión de trabajo.
const href = (to: To) => typeof to === 'string' ? to : createPath(to);
const navigation: Navigator = {
  createHref: href,
  go: delta => window.history.go(delta),
  push: to => window.location.assign(href(to)),
  replace: to => window.location.replace(href(to)),
};

export default function PublicRouter({ path, children }: { path: string; children: React.ReactNode }) {
  return <Router location={path} navigator={navigation}>
    {children}
    <CookieConsent />
  </Router>;
}
