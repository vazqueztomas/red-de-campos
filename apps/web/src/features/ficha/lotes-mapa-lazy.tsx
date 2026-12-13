'use client';

import dynamic from 'next/dynamic';

/** MapLibre toca `window`: se carga solo en el cliente. */
export const LotesMapaLazy = dynamic(() => import('./lotes-mapa').then((m) => m.LotesMapa), {
  ssr: false,
});
