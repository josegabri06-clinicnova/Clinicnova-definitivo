import { notFound, permanentRedirect } from 'next/navigation';
import { articles, isPage, metadataFor, origin } from '@/lib/public-pages';
import ClientCatchAll from '../ClientCatchAll';
import PublicRouter from '../PublicRouter';
import PublicView from '../PublicView';

type Props = {
  params: Promise<{ slug: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function pathFor(slug: string[]) {
  if (slug.some(segment => segment.includes('/'))) notFound();
  return '/' + slug.join('/');
}

export async function generateMetadata({ params }: Props) {
  return metadataFor(pathFor((await params).slug));
}

export default async function Page({ params, searchParams }: Props) {
  const path = pathFor((await params).slug);
  if (/^\/(admin(?:\/.*)?|doctor(?:\/login)?|presupuesto\/[^/]+)$/.test(path)) {
    return <ClientCatchAll />;
  }

  const article = articles.get(path);
  if (!article && !isPage(path)) notFound();

  // Una plantilla antigua publicó el valor literal de SearchAction como si fuese una consulta.
  if (path === '/blog') {
    const query = await searchParams;
    if (query.q === '{search_term_string}') {
      const remaining = new URLSearchParams();
      for (const [key, values] of Object.entries(query)) {
        if (key !== 'q' && values) for (const value of [values].flat()) remaining.append(key, value);
      }
      permanentRedirect('/blog' + (remaining.size ? '?' + remaining : ''));
    }
  }

  return <>
    {article && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
      '@context': 'https://schema.org', '@type': 'BlogPosting',
      mainEntityOfPage: origin + path, headline: article.title, description: article.excerpt,
      image: new URL(article.coverImage, origin).href,
      author: { '@type': 'Organization', name: 'ClinicNova' },
      publisher: { '@id': origin + '/#organization' },
      datePublished: article.publishedAt, dateModified: article.modifiedAt,
    }).replace(/</g, '\\u003c') }} />}
    <PublicRouter path={path}><PublicView path={path} /></PublicRouter>
  </>;
}
