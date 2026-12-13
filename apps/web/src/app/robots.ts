import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/features/landing/seo';

/** Se indexan la landing y las páginas legales; lo demás requiere sesión. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: ['/$', '/terminos', '/privacidad', '/registro', '/login'],
      disallow: '/',
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
