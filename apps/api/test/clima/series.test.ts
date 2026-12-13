import { describe, expect, it } from 'vitest';
import { createNasaPowerProvider, parsePower } from '../../src/modules/clima/provider';
import {
  addYears,
  agrupar,
  type DiaCombinado,
  hoyAr,
  lunesDe,
} from '../../src/modules/clima/series';

const dia = (
  fecha: string,
  estimadaMm: number | null,
  pluviometroMm: number | null = null,
): DiaCombinado => ({
  fecha,
  estimadaMm,
  pluviometroMm,
  tmax: 30,
  tmin: 10,
  humedadSuperficial: 0.4,
  humedadRaices: 0.5,
});

describe('series de clima', () => {
  it('fechas: lunes ISO, años con 29/2 y hoy en Argentina', () => {
    expect(lunesDe('2026-11-08')).toBe('2026-11-02'); // domingo
    expect(lunesDe('2026-11-02')).toBe('2026-11-02');
    expect(addYears('2028-02-29', -1)).toBe('2027-02-28');
    expect(hoyAr(new Date('2026-12-14T02:00:00Z'))).toBe('2026-12-13');
  });

  it('el pluviómetro manda y la estimación rellena los días sin carga', () => {
    const [mes] = agrupar(
      [
        dia('2026-11-01', 8),
        dia('2026-11-02', 5, 12),
        dia('2026-11-03', null),
        dia('2026-11-04', 3),
      ],
      'mes',
      7,
      true,
    );
    expect(mes).toMatchObject({
      periodo: '2026-11',
      lluviaMm: 23, // 8 (est.) + 12 (pluv.) + 3 (est.)
      lluviaPluviometroMm: 12,
      lluviaEstimadaMm: 16,
      diasPluviometro: 1,
      diasEstimados: 2,
      tmaxProm: 30,
    });
  });

  it('sin acceso no expone lo cargado y agrupa por semana y campaña', () => {
    const dias = [dia('2026-06-30', 1), dia('2026-07-01', 2)];
    const semanas = agrupar(dias, 'semana', 7, false);
    expect(semanas.map((s) => s.periodo)).toEqual(['2026-06-29']);
    expect(semanas[0].lluviaPluviometroMm).toBeNull();
    expect(agrupar(dias, 'campana', 7, false).map((c) => c.periodo)).toEqual([
      '2025/26',
      '2026/27',
    ]);
  });
});

describe('NASA POWER', () => {
  it('parsea la respuesta y convierte el fill value en null', () => {
    const dias = parsePower({
      header: { fill_value: -999 },
      properties: {
        parameter: {
          PRECTOTCORR: { '20261101': 8.7, '20261102': -999 },
          T2M_MAX: { '20261101': 26.1, '20261102': -999 },
          T2M_MIN: { '20261101': 17, '20261102': -999 },
          GWETTOP: { '20261101': 0.48, '20261102': -999 },
          GWETROOT: { '20261101': 0.48, '20261102': -999 },
        },
      },
    });
    expect(dias).toEqual([
      {
        fecha: '2026-11-01',
        lluviaMm: 8.7,
        tmax: 26.1,
        tmin: 17,
        humedadSuperficial: 0.48,
        humedadRaices: 0.48,
      },
      {
        fecha: '2026-11-02',
        lluviaMm: null,
        tmax: null,
        tmin: null,
        humedadSuperficial: null,
        humedadRaices: null,
      },
    ]);
  });

  it('pide el centro de la celda, nunca el punto del campo', async () => {
    const urls: string[] = [];
    const provider = createNasaPowerProvider({
      minIntervalMs: 0,
      fetch: (async (u: URL) => {
        urls.push(String(u));
        return new Response(JSON.stringify({ properties: { parameter: { PRECTOTCORR: {} } } }));
      }) as unknown as typeof fetch,
    });
    const celda = provider.celdaDe({ lat: -33.8734, lng: -60.5421 });
    expect(celda).toEqual({ lat: -34, lng: -60.625 });
    await provider.fetchDaily(celda, '2026-11-01', '2026-11-10');
    const q = new URL(urls[0]).searchParams;
    expect(q.get('latitude')).toBe('-34');
    expect(q.get('longitude')).toBe('-60.625');
    expect(q.get('start')).toBe('20261101');
  });

  it('un 429 tira para que la cola reintente', async () => {
    const provider = createNasaPowerProvider({
      minIntervalMs: 0,
      fetch: (async () => new Response('{}', { status: 429 })) as unknown as typeof fetch,
    });
    await expect(
      provider.fetchDaily({ lat: -34, lng: -60.625 }, '2026-11-01', '2026-11-02'),
    ).rejects.toThrow('429');
  });
});
