import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/features/landing/seo';

/** Se indexan la landing y las páginas legales; lo demás requiere sesión. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: ['/$', '/terminos', '/privacidad', '/registro', '/login'],
      disallow: [
        '/',
        '/admin',
        '/demo',
        '/i/',
        '/api/',
        '/campos',
        '/buscar',
        '/recorrido',
        '/notificaciones',
        '/acceso',
        '/invitaciones',
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
