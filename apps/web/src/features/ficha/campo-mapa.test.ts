import { describe, expect, it } from 'vitest';
import { lotesCollection, puntosAEncuadrar } from './campo-mapa';

const lote = (id: string, geom: unknown) =>
  ({ id, name: id, geom, cultivosActuales: [], superficieHa: null }) as never;

describe('mapa de la ficha completa', () => {
  it('encuadra el punto del campo y los vértices de los lotes con polígono', () => {
    const poly = {
      type: 'Polygon',
      coordinates: [
        [
          [-60.6, -33.9],
          [-60.5, -33.9],
          [-60.5, -33.8],
          [-60.6, -33.9],
        ],
      ],
    };
    const lotes = [lote('a', poly), lote('b', null)];
    expect(lotesCollection(lotes).features).toHaveLength(1);
    const pts = puntosAEncuadrar({ lat: -34, lng: -60.7 }, lotes);
    expect(pts[0]).toEqual([-60.7, -34]);
    expect(pts).toHaveLength(5);
  });
});
