import type { Metadata } from 'next';
import { blogArticles } from '@/mocks/blog';

export const origin = 'https://clinic-nova.com';

export const pages = {
  '/': ['Recuperación automática de huecos por WhatsApp para clínicas', 'Simula cómo ofrecer una cancelación a pacientes con una cita compatible y calcula cuántas visitas adicionales cubrirían el coste de ClinicNova.'],
  '/clinicas-dentales': ['Recupera huecos en tu clínica dental por WhatsApp', 'Comprueba cómo adelantar una cita dental respetando especialista, duración y gabinete. Prueba la simulación y calcula el coste para tu clínica.'],
  '/clinicas-esteticas': ['Gestión de citas para clínicas estéticas por WhatsApp', 'Organiza valoraciones y sesiones de distinta duración. Descubre qué citas puedes adelantar cuando se libera una cabina y cuándo interviene recepción.'],
  '/clinicas-medicas': ['Agenda para centros médicos y policlínicas', 'Coordina las agendas de varios especialistas, confirma consultas por WhatsApp y ofrece los huecos al paciente adecuado sin cambiar de profesional.'],
  '/demo': ['Demostración de la agenda para clínicas', 'Conoce el recorrido desde la reserva por WhatsApp hasta la confirmación de la cita y solicita una demostración para tu equipo.'],
  '/prueba-whatsapp': ['Prueba el asistente de citas por WhatsApp', 'Inicia una conversación de demostración con datos ficticios. Pregunta por horarios, pide una cita o prueba una cancelación.'],
  '/blog': ['Guías de gestión de citas para clínicas privadas', 'Guías para recepción y dirección sobre software dental, recordatorios por WhatsApp, cancelaciones y rentabilidad de la agenda.'],
  '/politica-de-privacidad': ['Política de privacidad', 'Información sobre el tratamiento de datos personales en ClinicNova y los canales para ejercer tus derechos.'],
  '/aviso-legal': ['Aviso legal', 'Identificación del titular de ClinicNova y condiciones de acceso y uso de este sitio web.'],
  '/politica-de-cookies': ['Política de cookies', 'Qué cookies utiliza el sitio web de ClinicNova y cómo gestionar tus preferencias.'],
  '/terminos-de-uso': ['Condiciones de contratación y uso', 'Consulta las condiciones de contratación de ClinicNova, el alcance del servicio y las condiciones de baja.'],
  '/contrato-encargado-tratamiento': ['Contrato de encargado del tratamiento', 'Consulta el contrato de tratamiento de datos entre ClinicNova y las clínicas que utilizan el servicio.'],
  '/subencargados': ['Subencargados del tratamiento', 'Proveedores que participan en la prestación de los servicios de ClinicNova y sus funciones.'],
  '/privacidad-pacientes': ['Información de privacidad para pacientes', 'Información para pacientes sobre el uso de sus datos por las clínicas que gestionan citas con ClinicNova.'],
} as const;

export type PagePath = keyof typeof pages;
export function isPage(path: string): path is PagePath {
  return Object.hasOwn(pages, path);
}
export const articles = new Map(blogArticles.map(article => ['/blog/' + article.slug, article]));

export const privateMetadata: Metadata = {
  title: 'Área privada', robots: { index: false, follow: false },
  alternates: null, openGraph: null, twitter: null,
};

export function metadataFor(path: string): Metadata {
  const article = articles.get(path);
  const fields = isPage(path) ? pages[path] : article && [article.title, article.excerpt];
  if (!fields) return privateMetadata;
  const [title, description] = fields;
  const url = origin + path;
  const images = [article?.coverImage ?? '/original-icon.png'];
  return {
    title, description, alternates: { canonical: url },
    openGraph: { title, description, url, images, siteName: 'ClinicNova', locale: 'es_ES',
      ...(article ? { type: 'article', publishedTime: article.publishedAt, modifiedTime: article.modifiedAt } : { type: 'website' }) },
    twitter: { card: article ? 'summary_large_image' : 'summary', title, description, images },
  };
}
