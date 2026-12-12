import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/admin/', '/doctor/', '/cal/', '/citas/', '/presupuesto/', '/webhook'],
    },
    sitemap: 'https://clinic-nova.com/sitemap.xml',
  };
}
