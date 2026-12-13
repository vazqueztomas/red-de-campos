import type { Map as MapLibreMap, Marker } from 'maplibre-gl';

/**
 * Marcador del campo en el mapa. Dos variantes, según lo que la persona puede ver:
 * - `exacto`: pin con la punta en el punto real (solo dueño y miembros con acceso).
 * - `aprox`: etiqueta centrada en la zona aproximada, sin punta, para no sugerir un punto
 *   preciso (ficha pública y búsqueda; la API solo manda `ubicacionAprox`).
 *
 * No depende solo del color: cada variante tiene su forma y lleva el nombre como texto visible
 * y como `aria-label`. Es un elemento del DOM (no necesita glyphs ni teselas extra).
 */

/** Colores del estilo "Lote" (`globals.css`): cultivo para el campo, tierra para el elegido. */
export const MARCADOR_COLOR = {
  campo: '#2d6a31', // --color-cultivo
  campoBorde: '#234f26', // --color-cultivo-oscuro
  seleccionado: '#7a4e2a', // --color-tierra
  zonaRelleno: '#2d6a31',
  zonaSeleccionada: '#7a4e2a',
} as const;

export type MarcadorVariante = 'exacto' | 'aprox';

export interface MarcadorCampoOpts {
  nombre: string;
  variante: MarcadorVariante;
  seleccionado?: boolean;
  /** Muestra el nombre siempre (si no, solo al pasar el mouse o con foco). Default: sí. */
  etiquetaVisible?: boolean;
  /** Si se pasa, el marcador es un botón (teclado y lector de pantalla). */
  onSelect?: () => void;
}

export interface MarcadorTextos {
  /** "{nombre}: ubicación del campo" */
  exacto: (nombre: string) => string;
  /** "{nombre}: zona aproximada" */
  aprox: (nombre: string) => string;
}

export interface MarcadorSpec {
  ariaLabel: string;
  etiqueta: string;
  /** Ancla del marcador de MapLibre: el pin apunta con la punta; la zona va centrada. */
  anchor: 'bottom' | 'center';
  color: string;
  className: string;
  etiquetaVisible: boolean;
  interactivo: boolean;
}

export function marcadorSpec(o: MarcadorCampoOpts, textos: MarcadorTextos): MarcadorSpec {
  const sel = o.seleccionado === true;
  return {
    ariaLabel: o.variante === 'exacto' ? textos.exacto(o.nombre) : textos.aprox(o.nombre),
    etiqueta: o.nombre,
    anchor: o.variante === 'exacto' ? 'bottom' : 'center',
    color: sel ? MARCADOR_COLOR.seleccionado : MARCADOR_COLOR.campo,
    className: [
      'marcador-campo',
      `marcador-campo--${o.variante}`,
      sel ? 'marcador-campo--seleccionado' : '',
    ]
      .filter(Boolean)
      .join(' '),
    etiquetaVisible: sel || o.etiquetaVisible !== false,
    interactivo: typeof o.onSelect === 'function',
  };
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Pin (gota con un punto blanco): la forma dice "punto exacto". */
function pinSvg(color: string, size: number) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 32');
  svg.setAttribute('width', String(size * 0.75));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute(
    'd',
    'M12 1C6 1 1.5 5.5 1.5 11.3 1.5 19 12 31 12 31s10.5-12 10.5-19.7C22.5 5.5 18 1 12 1z',
  );
  path.setAttribute('fill', color);
  path.setAttribute('stroke', '#ffffff');
  path.setAttribute('stroke-width', '2');
  const dot = document.createElementNS(SVG_NS, 'circle');
  dot.setAttribute('cx', '12');
  dot.setAttribute('cy', '11.5');
  dot.setAttribute('r', '4');
  dot.setAttribute('fill', '#ffffff');
  svg.append(path, dot);
  return svg;
}

/** Anillo punteado: la forma dice "zona", no "punto". */
function zonaSvg(color: string, size: number) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  const ring = document.createElementNS(SVG_NS, 'circle');
  ring.setAttribute('cx', '10');
  ring.setAttribute('cy', '10');
  ring.setAttribute('r', '7.5');
  ring.setAttribute('fill', '#ffffff');
  ring.setAttribute('stroke', color);
  ring.setAttribute('stroke-width', '3');
  ring.setAttribute('stroke-dasharray', '3.5 2.4');
  svg.append(ring);
  return svg;
}

/** Arma el elemento del marcador (el nombre va con `textContent`: nunca se interpreta HTML). */
export function crearElementoMarcador(spec: MarcadorSpec, variante: MarcadorVariante): HTMLElement {
  const el = document.createElement(spec.interactivo ? 'button' : 'div');
  if (spec.interactivo) (el as HTMLButtonElement).type = 'button';
  else el.setAttribute('role', 'img');
  el.className = spec.className;
  el.setAttribute('aria-label', spec.ariaLabel);
  el.title = spec.ariaLabel;
  el.dataset.testid = 'marcador-campo';
  el.dataset.variante = variante;
  const sel = spec.className.includes('--seleccionado');
  const size = variante === 'exacto' ? (sel ? 44 : 36) : sel ? 26 : 20;
  // Solo la forma ocupa lugar: así el ancla (punta del pin o centro de la zona) cae justo en el
  // punto. La etiqueta va posicionada aparte (arriba del pin, a la derecha de la zona).
  Object.assign(el.style, {
    // Sin `position`: MapLibre lo posiciona (absolute) con la clase `maplibregl-marker`.
    display: 'block',
    lineHeight: '0',
    background: 'transparent',
    border: '0',
    padding: '0',
    cursor: spec.interactivo ? 'pointer' : 'default',
    zIndex: sel ? '2' : '1',
  } satisfies Partial<CSSStyleDeclaration>);
  el.append(variante === 'exacto' ? pinSvg(spec.color, size) : zonaSvg(spec.color, size));

  const label = document.createElement('span');
  label.className = 'marcador-campo__etiqueta';
  label.textContent = spec.etiqueta;
  Object.assign(label.style, {
    background: '#ffffff',
    color: '#1a2b1e',
    border: `2px solid ${spec.color}`,
    borderRadius: '4px',
    padding: '1px 6px',
    fontSize: sel ? '14px' : '13px',
    fontWeight: '600',
    lineHeight: '1.3',
    whiteSpace: 'nowrap',
    maxWidth: '180px',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    boxShadow: '0 1px 2px rgba(0,0,0,.25)',
    display: spec.etiquetaVisible ? 'block' : 'none',
    position: 'absolute',
    ...(variante === 'exacto'
      ? { bottom: 'calc(100% + 2px)', left: '50%', transform: 'translateX(-50%)' }
      : { left: 'calc(100% + 4px)', top: '50%', transform: 'translateY(-50%)' }),
  } satisfies Partial<CSSStyleDeclaration>);
  el.append(label);
  if (!spec.etiquetaVisible) {
    const show = () => {
      label.style.display = 'block';
    };
    const hide = () => {
      label.style.display = 'none';
    };
    el.addEventListener('mouseenter', show);
    el.addEventListener('mouseleave', hide);
    el.addEventListener('focus', show);
    el.addEventListener('blur', hide);
  }
  return el;
}

/** Agrega el marcador al mapa y lo devuelve (para `remove()` al cambiar datos). */
export function agregarMarcadorCampo(
  maplibre: { Marker: typeof Marker },
  map: MapLibreMap,
  lngLat: [number, number],
  o: MarcadorCampoOpts,
  textos: MarcadorTextos,
  extra: { draggable?: boolean } = {},
): Marker {
  const spec = marcadorSpec(o, textos);
  const el = crearElementoMarcador(spec, o.variante);
  if (o.onSelect) {
    const onSelect = o.onSelect;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      onSelect();
    });
  }
  return new maplibre.Marker({ element: el, anchor: spec.anchor, draggable: extra.draggable })
    .setLngLat(lngLat)
    .addTo(map);
}

/** Bounds [[minLng, minLat], [maxLng, maxLat]] de una lista de puntos [lng, lat]. */
export function boundsDe(
  puntos: Array<[number, number]>,
): [[number, number], [number, number]] | null {
  if (puntos.length === 0) return null;
  let minLng = 180;
  let maxLng = -180;
  let minLat = 90;
  let maxLat = -90;
  for (const [lng, lat] of puntos) {
    minLng = Math.min(minLng, lng);
    maxLng = Math.max(maxLng, lng);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  }
  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}
