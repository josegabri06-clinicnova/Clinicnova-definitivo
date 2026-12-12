import type { MetadataRoute } from 'next';
import { articles, origin, pages } from '@/lib/public-pages';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...Object.keys(pages).map(path => ({ url: origin + path })),
    ...Array.from(articles, ([path, article]) => ({ url: origin + path, lastModified: article.modifiedAt })),
  ];
}
