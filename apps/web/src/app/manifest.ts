import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Tranquera',
    short_name: 'Tranquera',
    description: 'Datos de campos compartidos entre responsables y profesionales.',
    lang: 'es-AR',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#7a4e2a',
    theme_color: '#7a4e2a',
    shortcuts: [
      {
        name: 'Cargar lluvia',
        short_name: 'Lluvia',
        description: 'Anotar la lluvia de hoy en un toque',
        url: '/?rapida=1',
      },
    ],
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
