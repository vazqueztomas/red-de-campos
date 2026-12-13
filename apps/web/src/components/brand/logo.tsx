/** Símbolo de Tranquera: tranquera abierta cuyo refuerzo forma una A. Toma el color del texto. */
export function LogoSimbolo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true" focusable="false">
      <g
        fill="none"
        stroke="currentColor"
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
  );
}
