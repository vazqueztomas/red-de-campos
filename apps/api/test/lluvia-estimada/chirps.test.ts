import { describe, expect, it } from 'vitest';
import { chirpsUrl, leerPunto, lzwDecode, pixelDe } from '../../src/modules/lluvia-estimada/chirps';
import { fakeTiff, fetchConRango, lzwEncode } from './fake-tiff';

describe('lzwDecode', () => {
  it('recupera datos repetitivos, aleatorios y con cadenas KwKwK', () => {
    const rep = new Uint8Array(20_000).map((_, i) => (i % 7 === 0 ? 0 : 65));
    const kw = Uint8Array.from([7, 7, 7, 7, 7, 7, 7, 7, 1, 1, 1, 1, 1, 1]);
    let seed = 42;
    const rnd = new Uint8Array(6_000).map(() => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed >> 16;
    });
    for (const data of [rep, kw, rnd]) {
      expect(Array.from(lzwDecode(lzwEncode(data), data.length))).toEqual(Array.from(data));
    }
  });
});

describe('pixelDe', () => {
  it('ubica Pergamino en la grilla de 0,05° y devuelve el centro del píxel', () => {
    const p = pixelDe(-33.91, -60.84);
    expect(p).toMatchObject({ row: 1878, col: 2383 });
    expect(Math.abs(p.lat - -33.91)).toBeLessThan(0.03);
    expect(Math.abs(p.lng - -60.84)).toBeLessThan(0.03);
  });
  it('arma la URL del día', () => {
    expect(chirpsUrl('2026-12-01')).toMatch(/\/2026\/chirps-v3\.0\.prelim\.2026\.12\.01\.tif$/);
  });
});

describe('leerPunto', () => {
  it('lee el valor de un píxel con pedidos por rango, sin bajar el archivo entero', async () => {
    const file = fakeTiff([{ row: 1878, col: 2383, mm: 15.9 }]);
    const pedidos: string[] = [];
    const base = fetchConRango({ [chirpsUrl('2026-12-13')]: file });
    const fake = (async (url: string, init: RequestInit) => {
      pedidos.push((init.headers as Record<string, string>).Range);
      return base(url, init);
    }) as unknown as typeof fetch;
    expect(await leerPunto(fake, '2026-12-13', 1878, 2383)).toBe(15.9);
    expect(pedidos.every((r) => /^bytes=\d+-\d*$/.test(r))).toBe(true);
  });

  it('devuelve null si el día todavía no está publicado (404)', async () => {
    const fake = (async () => new Response('', { status: 404 })) as unknown as typeof fetch;
    expect(await leerPunto(fake, '2026-12-13', 10, 10)).toBeNull();
  });
});
