import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { HomeGate } from '@/features/landing/home-gate';
import { Landing } from '@/features/landing/landing';
import { LANDING_DESCRIPTION, LANDING_JSON_LD, LANDING_TITLE } from '@/features/landing/seo';

export const metadata: Metadata = {
  title: { absolute: LANDING_TITLE },
  description: LANDING_DESCRIPTION,
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    locale: 'es_AR',
    siteName: 'Tranquera',
    url: '/',
    title: LANDING_TITLE,
    description: LANDING_DESCRIPTION,
  },
  twitter: { card: 'summary_large_image', title: LANDING_TITLE, description: LANDING_DESCRIPTION },
};

/** Cookie de sesión de la API (llega same-origin por el rewrite `/api`). */
const SESSION_COOKIE = 'sid';

/**
 * Sin cookie de sesión se sirve la landing directo en el HTML (rápido e indexable). Con cookie,
 * el inicio del usuario; si la sesión resulta vencida, `HomeGate` cae a la landing.
 */
export default async function Page() {
  const store = await cookies();
  const landing = (
    <>
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON estático propio, sin datos de usuarios.
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(LANDING_JSON_LD).replace(/</g, '\\u003c'),
        }}
      />
      <Landing />
    </>
  );
  if (!store.has(SESSION_COOKIE)) return landing;
  return <HomeGate landing={landing} />;
}
