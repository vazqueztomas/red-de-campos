'use client';

import dynamic from 'next/dynamic';

/** MapLibre toca `window`: se carga solo en el cliente. */
export const VisitasMapaLazy = dynamic(() => import('./visitas-mapa').then((m) => m.VisitasMapa), {
  ssr: false,
});
