import { ImageResponse } from 'next/og';

export const alt = 'Tranquera: los datos de tu campo, a mano de quien trabaja en él';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** Imagen para compartir (Open Graph / redes), generada en el build con los colores de la marca. */
export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: 72,
        background: '#f4f1e8',
        color: '#1a2b1e',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
        <svg width="96" height="96" viewBox="0 0 48 48" role="img" aria-label="Tranquera">
          <g
            fill="none"
            stroke="#7a4e2a"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M7 7V43" />
            <path d="M42 9V43" />
            <path d="M7 13L31 18" />
            <path d="M7 35L31 33" />
            <path d="M31 18V33" />
            <path d="M10.5 34.5L19 15.8 28.5 33.2" />
            <path d="M14.6 25.5L24 24.6" />
          </g>
        </svg>
        <span style={{ fontSize: 64, fontWeight: 800 }}>Tranquera</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        <span style={{ fontSize: 68, fontWeight: 800, lineHeight: 1.05, maxWidth: 1000 }}>
          Los datos de tu campo, a mano de quien trabaja en él.
        </span>
        <span style={{ fontSize: 32, color: '#4f5b50' }}>
          Lluvias, lotes, cultivos y suelo · Vos aprobás quién los ve · Funciona sin señal
        </span>
      </div>
      <div style={{ display: 'flex', height: 16, background: '#2d6a31', borderRadius: 8 }} />
    </div>,
    size,
  );
}
