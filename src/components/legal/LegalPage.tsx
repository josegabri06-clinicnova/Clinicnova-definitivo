import { useEffect, lazy, Suspense, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../../views/home/components/Navbar';
import { LEGAL } from '../../lib/legal-info';

const Footer = lazy(() => import('../../views/home/components/Footer'));

/** Enlaces entre todos los textos legales, para que el usuario los encuentre desde cualquiera. */
export const LEGAL_LINKS = [
  { to: '/aviso-legal', label: 'Aviso legal' },
  { to: '/politica-de-privacidad', label: 'Política de privacidad' },
  { to: '/politica-de-cookies', label: 'Política de cookies' },
  { to: '/terminos-de-uso', label: 'Condiciones de contratación y uso' },
  { to: '/contrato-encargado-tratamiento', label: 'Contrato de encargado del tratamiento' },
  { to: '/subencargados', label: 'Subencargados' },
  { to: '/privacidad-pacientes', label: 'Información para pacientes' },
];

interface LegalPageProps {
  title: string;
  description: string;
  path: string;
  children: ReactNode;
  /** Las páginas de uso interno o contractual pueden no indexarse. */
  noindex?: boolean;
}

function setMeta(name: string, content: string, isProperty = false) {
  const attribute = isProperty ? 'property' : 'name';
  let element = document.querySelector(`meta[${attribute}="${name}"]`);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, name);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

export default function LegalPage({ title, description, path, children, noindex }: LegalPageProps) {
  useEffect(() => {
    const fullTitle = `${title} - ClinicNova`;
    document.title = fullTitle;
    setMeta('description', description);
    setMeta('robots', noindex ? 'noindex, follow' : 'index, follow');
    setMeta('og:title', fullTitle, true);
    setMeta('og:description', description, true);
    setMeta('og:url', `${LEGAL.web}${path}`, true);
    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = `${LEGAL.web}${path}`;
    window.scrollTo(0, 0);
  }, [title, description, path, noindex]);

  return (
    <div className="min-h-screen bg-white">
      <Navbar isScrolled={true} />
      <main className="pt-32 pb-20 px-6">
        <article className="max-w-4xl mx-auto">
          <h1 className="text-4xl md:text-5xl font-bold text-[#0A0F1A] mb-4">{title}</h1>
          <p className="text-sm text-[#6B7280] mb-10">
            Versión vigente: {LEGAL.fechaVersion}
          </p>
          <div className="legal-text space-y-8 text-[#374151] text-base leading-relaxed">{children}</div>

          <nav aria-label="Textos legales" className="mt-16 pt-8 border-t border-[#E5E7EB]">
            <p className="text-sm font-semibold text-[#0A0F1A] mb-3">Otros textos legales</p>
            <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
              {LEGAL_LINKS.filter((l) => l.to !== path).map((l) => (
                <li key={l.to}>
                  <Link to={l.to} className="text-[#2563EB] hover:underline">{l.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        </article>
      </main>
      <Suspense fallback={null}>
        <Footer />
      </Suspense>
    </div>
  );
}

/** Sección con título h2. */
export function S({ n, title, children, id }: { n?: string | number; title: string; children: ReactNode; id?: string }) {
  return (
    <section id={id}>
      <h2 className="text-2xl font-semibold text-[#0A0F1A] mb-4">{n != null ? `${n}. ` : ''}{title}</h2>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

export function Box({ children }: { children: ReactNode }) {
  return <div className="bg-[#F9FAFB] border border-[#E5E7EB] p-6 rounded-lg space-y-2">{children}</div>;
}

export function UL({ children }: { children: ReactNode }) {
  return <ul className="list-disc pl-6 space-y-2">{children}</ul>;
}

export function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto border border-[#E5E7EB] rounded-lg">
      <table className="w-full text-sm">
        <thead className="bg-[#F9FAFB]">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-4 py-3 text-left font-semibold text-[#0A0F1A] align-top">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-[#E5E7EB]">
              {r.map((c, j) => (
                <td key={j} className="px-4 py-3 align-top">{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Enlace interno con estilo. */
export function L({ to, children }: { to: string; children: ReactNode }) {
  return <Link to={to} className="text-[#2563EB] hover:underline">{children}</Link>;
}
