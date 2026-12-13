import { describe, expect, it } from 'vitest';
import { vencePronto } from './api';

const NOW = Date.parse('2026-12-13T12:00:00Z');
const day = 24 * 3600 * 1000;

describe('vencePronto', () => {
  it('sin vencimiento no vence', () => expect(vencePronto(null, NOW)).toBe(false));
  it('7 días o menos: vence pronto (igual que la ventana de la API)', () => {
    expect(vencePronto(new Date(NOW + 7 * day).toISOString(), NOW)).toBe(true);
    expect(vencePronto(new Date(NOW + 1 * day).toISOString(), NOW)).toBe(true);
  });
  it('más de 7 días: no', () =>
    expect(vencePronto(new Date(NOW + 7 * day + 1000).toISOString(), NOW)).toBe(false));
});
