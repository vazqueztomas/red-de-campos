import { createSerwistRoute } from '@serwist/turbopack';

// Revisión estable por build para el precache de la página offline.
const revision = process.env.NEXT_PUBLIC_BUILD_ID ?? process.env.GITHUB_SHA ?? 'dev';

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute(
  {
    additionalPrecacheEntries: [{ url: '/~offline', revision }],
    swSrc: 'src/app/sw.ts',
    useNativeEsbuild: true,
  },
);
