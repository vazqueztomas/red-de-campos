/** Textos de SEO de la landing (también los usa la imagen de Open Graph). */
export const LANDING_TITLE = 'Tranquera · Los datos de tu campo, a mano de quien trabaja en él';

export const LANDING_DESCRIPTION =
  'Lluvias por pluviómetro, lotes, cultivos y análisis de suelo de tu campo en un solo lugar. Vos aprobás quién los ve, y muestreadores y agrónomos los consultan en el lote, incluso sin señal. Gratis.';

/** URL pública del sitio (absolutiza Open Graph, sitemap y robots). */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://tranquera-app.vercel.app';

/** Datos estructurados (schema.org) de la landing: solo hechos que la propia página afirma. */
export const LANDING_JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: 'Tranquera',
      url: SITE_URL,
      logo: `${SITE_URL}/icons/icon-512.png`,
    },
    {
      '@type': 'WebApplication',
      '@id': `${SITE_URL}/#app`,
      name: 'Tranquera',
      url: SITE_URL,
      description: LANDING_DESCRIPTION,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      inLanguage: 'es-AR',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'ARS' },
      publisher: { '@id': `${SITE_URL}/#organization` },
    },
  ],
};
