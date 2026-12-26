import Link from 'next/link';

/**
 * Piezas del estilo "Lote" para celular: tarjetas crema con borde de 1,5 px, filas de lista con
 * ícono + flecha y zonas táctiles de 48 px o más. Solo diseño: no llevan lógica.
 */

const ICONOS = {
  inicio: 'M4 11l8-7 8 7M6 10v10h12V10M10 20v-6h4v6',
  menu: 'M5 7h14M5 12h14M5 17h14',
  buscar: 'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5',
  campana: 'M6 16V11a6 6 0 1112 0v5l2 2H4zM10 21h4',
  visitas: 'M12 21s7-6 7-11a7 7 0 10-14 0c0 5 7 11 7 11zM12 12a2 2 0 100-4 2 2 0 000 4z',
  gente: 'M9 11a3 3 0 100-6 3 3 0 000 6zM3 20a6 6 0 0112 0M16 11a2.5 2.5 0 100-5M17 14a5 5 0 014 5',
  ruta: 'M6 19a2 2 0 100-4 2 2 0 000 4zM18 9a2 2 0 100-4 2 2 0 000 4zM8 17h6a3 3 0 000-6h-4a3 3 0 010-6h6',
  comparar: 'M7 4v16M17 4v16M3 8l4-4 4 4M13 16l4 4 4-4',
  lluvia: 'M7 16a4 4 0 010-8 5 5 0 019.5 1A3.5 3.5 0 0116 16zM9 19l-1 2M13 19l-1 2M17 19l-1 2',
  mapa: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
  lista: 'M4 6h16M4 12h16M4 18h16',
  flecha: 'M9 5l7 7-7 7',
  mas: 'M12 5v14M5 12h14',
  salir: 'M15 4h4a1 1 0 011 1v14a1 1 0 01-1 1h-4M10 8l-4 4 4 4M6 12h10',
  entrar: 'M9 4H5a1 1 0 00-1 1v14a1 1 0 001 1h4M14 8l4 4-4 4M18 12H8',
} as const;

export type NombreIcono = keyof typeof ICONOS;

export function Icono({
  nombre,
  className = 'size-5',
}: {
  nombre: NombreIcono;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={`shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ICONOS[nombre]} />
    </svg>
  );
}

/** Contenedor crema con borde, para agrupar filas o datos. */
export const tarjeta = 'rounded-sm border-[1.5px] border-linea bg-tarjeta';

/** Botón secundario (borde, fondo crema) de 48 px. */
export const botonSecundario =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-sm border-[1.5px] border-linea bg-tarjeta px-4 font-semibold text-tinta';

/** Lista de filas de navegación dentro de una tarjeta. */
export function ListaFilas({
  children,
  className = '',
  ...rest
}: {
  children: React.ReactNode;
  className?: string;
  'aria-label'?: string;
  'data-testid'?: string;
}) {
  return (
    <ul className={`${tarjeta} divide-y divide-linea overflow-hidden ${className}`} {...rest}>
      {children}
    </ul>
  );
}

/** Fila de navegación: ícono, título, detalle opcional y flecha. */
export function FilaEnlace({
  href,
  icono,
  titulo,
  detalle,
  testId,
}: {
  href: string;
  icono: NombreIcono;
  titulo: string;
  detalle?: string;
  testId?: string;
}) {
  return (
    <li>
      <Link
        href={href}
        data-testid={testId}
        className="flex min-h-14 items-center gap-3 px-3.5 py-2 text-tinta no-underline"
      >
        <span className="flex text-cultivo">
          <Icono nombre={icono} className="size-[22px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold">{titulo}</span>
          {detalle && <span className="block text-sm text-tinta-2">{detalle}</span>}
        </span>
        <span className="flex text-tinta-2">
          <Icono nombre="flecha" className="size-[18px]" />
        </span>
      </Link>
    </li>
  );
}
