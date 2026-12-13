'use client';

import dynamic from 'next/dynamic';

/** Terra Draw y MapLibre tocan `window`: se cargan solo en el cliente. */
export const LoteMapaLazy = dynamic(() => import('./lote-mapa').then((m) => m.LoteMapa), {
  ssr: false,
});
