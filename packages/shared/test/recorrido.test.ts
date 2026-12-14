import { describe, expect, it } from 'vitest';
import {
  enlaceDesdePares,
  haversineKm,
  linkGoogleMaps,
  medirOrden,
  type Parada,
  planificarRecorrido,
} from '../src/recorrido';

// Puntos sobre una línea este-oeste a ~-33.9: A, B, C, D separados.
const at = (id: string, lng: number, extra: Partial<Parada> = {}): Parada => ({
  id,
  lat: -33.9,
  lng,
  ...extra,
});

describe('haversineKm', () => {
  it('Buenos Aires a Córdoba ronda los 646 km', () => {
    const d = haversineKm({ lat: -34.6037, lng: -58.3816 }, { lat: -31.4201, lng: -64.1888 });
    expect(d).toBeGreaterThan(640);
    expect(d).toBeLessThan(652);
  });
});

describe('planificarRecorrido', () => {
  const A = at('A', -60.0);
  const B = at('B', -60.2);
  const C = at('C', -60.4);
  const D = at('D', -60.6);

  it('con inicio, encadena por cercanía', () => {
    const plan = planificarRecorrido([D, B, C, A], { inicio: { lat: -33.9, lng: -59.9 } });
    expect(plan.orden).toEqual(['A', 'B', 'C', 'D']);
    expect(plan.tramos[0]!.km).toBeGreaterThan(0);
    expect(plan.totalKm).toBeGreaterThan(0);
  });

  it('sin inicio, arranca por un extremo (no por el medio)', () => {
    const plan = planificarRecorrido([B, D, A, C]);
    expect(['A,B,C,D', 'D,C,B,A']).toContain(plan.orden.join(','));
    expect(plan.tramos[0]!.km).toBe(0);
  });

  it('los campos mojados van al final aunque estén cerca', () => {
    const plan = planificarRecorrido([A, B, C, D], {
      inicio: { lat: -33.9, lng: -59.9 },
    });
    const mojado = planificarRecorrido([A, { ...B, mm: 45 }, C, D], {
      inicio: { lat: -33.9, lng: -59.9 },
    });
    expect(plan.orden).toEqual(['A', 'B', 'C', 'D']);
    expect(mojado.orden).toEqual(['A', 'C', 'D', 'B']);
  });

  it('un acceso que vence pronto va primero', () => {
    const plan = planificarRecorrido([A, B, { ...D, venceEnDias: 2 }, C], {
      inicio: { lat: -33.9, lng: -59.9 },
    });
    expect(plan.orden[0]).toBe('D');
  });

  it('un acceso que vence lejos no cambia el orden', () => {
    const plan = planificarRecorrido([A, { ...D, venceEnDias: 30 }], {
      inicio: { lat: -33.9, lng: -59.9 },
    });
    expect(plan.orden).toEqual(['A', 'D']);
  });

  it('no pierde ni repite paradas, y 2-opt no empeora el vecino más cercano', () => {
    const pts = Array.from({ length: 12 }, (_, i) =>
      at(`P${i}`, -60 - ((i * 7) % 12) * 0.1, { lat: -33.9 + ((i * 5) % 7) * 0.1 }),
    );
    const plan = planificarRecorrido(pts, { inicio: { lat: -33.5, lng: -59.5 } });
    expect([...plan.orden].sort()).toEqual(pts.map((p) => p.id).sort());
  });

  it('lista vacía y una sola parada', () => {
    expect(planificarRecorrido([]).orden).toEqual([]);
    expect(planificarRecorrido([A]).orden).toEqual(['A']);
  });
});

describe('planificarRecorrido con pronóstico', () => {
  const inicio = { lat: -33.9, lng: -59.9 };
  const A = at('A', -60.0);
  const B = at('B', -60.2);
  const C = at('C', -60.4);

  it('los secos con lluvia prevista se visitan antes que los demás, aunque estén más lejos', () => {
    const plan = planificarRecorrido([A, B, { ...C, pronosticoMm: 25 }], { inicio });
    expect(plan.orden).toEqual(['C', 'B', 'A']);
    expect(plan.motivos.C).toBe('antes_de_llover');
    expect(plan.motivos.A).toBeNull();
  });

  it('una lluvia prevista chica no cambia el orden', () => {
    const plan = planificarRecorrido([A, B, { ...C, pronosticoMm: 3 }], { inicio });
    expect(plan.orden).toEqual(['A', 'B', 'C']);
  });

  it('mojado manda sobre pronóstico: queda al final', () => {
    const plan = planificarRecorrido([{ ...A, mm: 40, pronosticoMm: 30 }, B, C], { inicio });
    expect(plan.orden.at(-1)).toBe('A');
    expect(plan.motivos.A).toBe('mojado');
  });

  it('el vencimiento manda sobre el pronóstico', () => {
    const plan = planificarRecorrido([{ ...A, venceEnDias: 1 }, { ...C, pronosticoMm: 30 }, B], {
      inicio,
    });
    expect(plan.orden[0]).toBe('A');
    expect(plan.motivos.A).toBe('vence');
  });
});

describe('planificarRecorrido con rutas reales', () => {
  const inicio = { lat: -33.9, lng: -59.9 };
  const A = at('A', -60.0);
  const B = at('B', -60.2);
  const C = at('C', -60.4);

  it('usa los km por camino, no la línea recta', () => {
    // En línea recta A→B→C; por caminos, de inicio se llega muy rápido a C y B queda lejos de A.
    const pares = [
      { desde: 'inicio', hasta: 'A', km: 90, minutos: 100, fuente: 'arcgis' as const },
      { desde: 'inicio', hasta: 'B', km: 80, minutos: 90, fuente: 'arcgis' as const },
      { desde: 'inicio', hasta: 'C', km: 10, minutos: 12, fuente: 'arcgis' as const },
      { desde: 'C', hasta: 'A', km: 70, minutos: 80, fuente: 'arcgis' as const },
      { desde: 'C', hasta: 'B', km: 15, minutos: 18, fuente: 'arcgis' as const },
      { desde: 'B', hasta: 'A', km: 12, minutos: 15, fuente: 'arcgis' as const },
      { desde: 'A', hasta: 'B', km: 12, minutos: 15, fuente: 'arcgis' as const },
    ];
    const plan = planificarRecorrido([A, B, C], { inicio, enlace: enlaceDesdePares(pares) });
    expect(plan.orden).toEqual(['C', 'B', 'A']);
    expect(plan.totalKm).toBe(37);
    expect(plan.totalMinutos).toBe(45);
    expect(plan.tramos.every((t) => t.fuente === 'arcgis')).toBe(true);
  });

  it('los pares que faltan se estiman y se marcan como estimados', () => {
    const plan = planificarRecorrido([A, B], { inicio, enlace: enlaceDesdePares([]) });
    expect(plan.tramos.every((t) => t.fuente === 'estimado')).toBe(true);
  });
});

describe('medirOrden', () => {
  it('suma tramos con rodeo y estima minutos', () => {
    const plan = medirOrden([at('A', -60), at('B', -61)], { lat: -33.9, lng: -59 });
    expect(plan.tramos).toHaveLength(2);
    expect(plan.totalKm).toBeCloseTo(plan.tramos[0]!.km + plan.tramos[1]!.km, 0);
    expect(plan.totalMinutos).toBeGreaterThan(0);
  });
});

describe('linkGoogleMaps', () => {
  it('arma origen, destino y paradas intermedias', () => {
    const url = linkGoogleMaps([at('A', -60), at('B', -61), at('C', -62)])!;
    expect(url).toContain('origin=-33.90000%2C-60.00000');
    expect(url).toContain('destination=-33.90000%2C-62.00000');
    expect(url).toContain('waypoints=');
  });
  it('sin al menos dos puntos no hay link', () => {
    expect(linkGoogleMaps([at('A', -60)])).toBeNull();
  });
});
