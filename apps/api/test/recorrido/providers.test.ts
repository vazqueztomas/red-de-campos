import { describe, expect, it, vi } from 'vitest';
import {
  createArcgisRouting,
  createMetnoForecast,
  lluviaPrevista,
  parseMetno,
  parseOdCostMatrix,
} from '../../src/modules/recorrido/providers';

describe('parseOdCostMatrix', () => {
  const body = {
    odCostMatrix: {
      costAttributeNames: ['TravelTime', 'Kilometers'],
      '1': { '2': [14.5, 18.2], '3': [30, 41] },
      '2': { '1': [15, 18.5] },
    },
  };
  it('lee tiempo (min) y distancia (km) por par', () => {
    const m = parseOdCostMatrix(body, 3);
    expect(m[0]![1]).toEqual({ km: 18.2, minutos: 14.5 });
    expect(m[0]![2]).toEqual({ km: 41, minutos: 30 });
    expect(m[1]![0]).toEqual({ km: 18.5, minutos: 15 });
    expect(m[2]![0]).toBeNull();
  });
  it('tira ante un error de ArcGIS o una respuesta rara', () => {
    expect(() => parseOdCostMatrix({ error: { code: 403, message: 'sin permiso' } }, 2)).toThrow(
      /403/,
    );
    expect(() => parseOdCostMatrix({}, 2)).toThrow();
    expect(() =>
      parseOdCostMatrix({ odCostMatrix: { costAttributeNames: ['Otro'] } }, 2),
    ).toThrow();
  });
});

describe('createArcgisRouting', () => {
  it('manda la clave y los puntos al servicio y parsea la respuesta', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        odCostMatrix: {
          costAttributeNames: ['TravelTime', 'Kilometers'],
          '1': { '2': [10, 12] },
          '2': { '1': [11, 13] },
        },
      }),
    );
    const r = createArcgisRouting({ apiKey: 'k'.repeat(30), fetch: fetchMock as never });
    const m = await r.matrix([
      { lat: -33.9, lng: -60.5 },
      { lat: -34, lng: -60.6 },
    ]);
    expect(m[0]![1]).toEqual({ km: 12, minutos: 10 });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, { body: URLSearchParams }];
    expect(init.body.get('token')).toBe('k'.repeat(30));
    expect(JSON.parse(init.body.get('origins')!).features).toHaveLength(2);
  });
  it('tira si el servicio responde con error HTTP', async () => {
    const r = createArcgisRouting({
      apiKey: 'k'.repeat(30),
      fetch: (async () => new Response('x', { status: 500 })) as never,
    });
    await expect(r.matrix([{ lat: 0, lng: 0 }])).rejects.toThrow(/500/);
  });
});

describe('MET Norway', () => {
  const serie = {
    properties: {
      timeseries: [
        {
          time: '2026-12-13T12:00:00Z',
          data: { next_6_hours: { details: { precipitation_amount: 2 } } },
        },
        {
          time: '2026-12-13T13:00:00Z',
          data: { next_6_hours: { details: { precipitation_amount: 9 } } },
        },
        {
          time: '2026-12-13T18:00:00Z',
          data: { next_6_hours: { details: { precipitation_amount: 3 } } },
        },
        {
          time: '2026-12-14T00:00:00Z',
          data: { next_1_hours: { details: { precipitation_amount: 1 } } },
        },
      ],
    },
  };
  it('toma solo tramos de 6 h alineados (sin superponer) y descarta los demás', () => {
    expect(parseMetno(serie)).toEqual([
      { t: '2026-12-13T12:00:00Z', mm: 2 },
      { t: '2026-12-13T18:00:00Z', mm: 3 },
    ]);
  });
  it('redondea la celda a 0,1° y se identifica con User-Agent', async () => {
    const fetchMock = vi.fn(async () => Response.json(serie));
    const p = createMetnoForecast({
      userAgent: 'Tranquera/1.0 (+https://x.test)',
      fetch: fetchMock as never,
    });
    const celda = p.celdaDe({ lat: -33.8765, lng: -60.5432 });
    expect(celda).toEqual({ lat: -33.9, lng: -60.5 });
    await p.fetch(celda);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      { headers: Record<string, string> },
    ];
    expect(url).toContain('lat=-33.9&lon=-60.5');
    expect(init.headers['User-Agent']).toContain('Tranquera');
  });
  it('lluviaPrevista suma la ventana y devuelve null si el pronóstico no la cubre', () => {
    const tramos = Array.from({ length: 12 }, (_, i) => ({
      t: new Date(Date.UTC(2026, 11, 13, 12 + i * 6)).toISOString(),
      mm: 1,
    }));
    const desde = new Date('2026-12-13T15:00:00Z');
    expect(lluviaPrevista(tramos, desde, 24)).toBe(5); // en curso + 4 tramos que empiezan dentro
    expect(lluviaPrevista(tramos, desde, 24 * 7)).toBeNull();
    expect(lluviaPrevista([], desde, 24)).toBeNull();
  });
});
