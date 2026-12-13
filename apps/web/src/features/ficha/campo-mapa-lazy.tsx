'use client';

import dynamic from 'next/dynamic';

/** MapLibre toca `window`: se carga solo en el cliente. */
export const CampoMapaLazy = dynamic(() => import('./campo-mapa').then((m) => m.CampoMapa), {
  ssr: false,
});
