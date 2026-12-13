// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  agregarMarcadorCampo,
  boundsDe,
  crearElementoMarcador,
  MARCADOR_COLOR,
  marcadorSpec,
} from './marcador-campo';

const textos = {
  exacto: (n: string) => `${n}: ubicación del campo`,
  aprox: (n: string) => `${n}: zona aproximada`,
};

describe('marcador del campo', () => {
  it('exacto: pin anclado abajo, color cultivo y nombre visible', () => {
    const s = marcadorSpec({ nombre: 'La Unión', variante: 'exacto' }, textos);
    expect(s).toMatchObject({
      anchor: 'bottom',
      color: MARCADOR_COLOR.campo,
      etiqueta: 'La Unión',
      etiquetaVisible: true,
      ariaLabel: 'La Unión: ubicación del campo',
      interactivo: false,
    });
  });

  it('aprox: centrado en la zona y dice "zona aproximada"', () => {
    const s = marcadorSpec({ nombre: 'El Ombú', variante: 'aprox' }, textos);
    expect(s.anchor).toBe('center');
    expect(s.ariaLabel).toBe('El Ombú: zona aproximada');
  });

  it('seleccionado: color tierra y la etiqueta se ve aunque esté oculta por defecto', () => {
    const s = marcadorSpec(
      { nombre: 'X', variante: 'aprox', seleccionado: true, etiquetaVisible: false },
      textos,
    );
    expect(s.color).toBe(MARCADOR_COLOR.seleccionado);
    expect(s.etiquetaVisible).toBe(true);
    expect(s.className).toContain('marcador-campo--seleccionado');
  });

  it('no depende solo del color: forma distinta por variante y texto con el nombre', () => {
    const pin = crearElementoMarcador(
      marcadorSpec({ nombre: 'A', variante: 'exacto' }, textos),
      'exacto',
    );
    const zona = crearElementoMarcador(
      marcadorSpec({ nombre: 'B', variante: 'aprox' }, textos),
      'aprox',
    );
    expect(pin.querySelector('path')).not.toBeNull();
    expect(zona.querySelector('path')).toBeNull();
    expect(zona.querySelector('circle')?.getAttribute('stroke-dasharray')).toBeTruthy();
    expect(pin.textContent).toBe('A');
    expect(pin.getAttribute('role')).toBe('img');
    expect(pin.getAttribute('aria-label')).toBe('A: ubicación del campo');
  });

  it('el nombre se escribe como texto, nunca como HTML', () => {
    const el = crearElementoMarcador(
      marcadorSpec({ nombre: '<img src=x onerror=alert(1)>', variante: 'exacto' }, textos),
      'exacto',
    );
    expect(el.querySelector('img')).toBeNull();
    expect(el.textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('con onSelect es un botón accesible por teclado y llama al seleccionar', () => {
    const onSelect = vi.fn();
    const added: { el?: HTMLElement; anchor?: string; lngLat?: unknown } = {};
    class FakeMarker {
      constructor(o: { element: HTMLElement; anchor: string }) {
        added.el = o.element;
        added.anchor = o.anchor;
      }
      setLngLat(l: unknown) {
        added.lngLat = l;
        return this;
      }
      addTo() {
        return this;
      }
    }
    agregarMarcadorCampo(
      { Marker: FakeMarker as never },
      {} as never,
      [-60.5, -33.9],
      { nombre: 'C', variante: 'aprox', onSelect, etiquetaVisible: false },
      textos,
    );
    const el = added.el!;
    expect(el.tagName).toBe('BUTTON');
    expect(added.anchor).toBe('center');
    expect(added.lngLat).toEqual([-60.5, -33.9]);
    const label = el.querySelector('.marcador-campo__etiqueta') as HTMLElement;
    expect(label.style.display).toBe('none');
    el.dispatchEvent(new Event('focus'));
    expect(label.style.display).toBe('block');
    el.click();
    expect(onSelect).toHaveBeenCalledOnce();
  });

  it('boundsDe encuadra todos los puntos', () => {
    expect(boundsDe([])).toBeNull();
    expect(
      boundsDe([
        [-61, -34],
        [-60, -33],
        [-60.5, -35],
      ]),
    ).toEqual([
      [-61, -35],
      [-60, -33],
    ]);
  });
});
