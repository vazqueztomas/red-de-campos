import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';

describe('loadConfig', () => {
  it('falla si falta DATABASE_URL', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });

  it('aplica defaults y usa WEB_ORIGIN como origen permitido', () => {
    const c = loadConfig({ DATABASE_URL: 'postgres://u:p@localhost:5432/x' });
    expect(c.PORT).toBe(3001);
    expect(c.ALLOWED_ORIGINS).toEqual(['http://localhost:3000']);
  });

  it('parsea ALLOWED_ORIGINS separados por coma', () => {
    const c = loadConfig({
      DATABASE_URL: 'postgres://u:p@localhost:5432/x',
      ALLOWED_ORIGINS: 'https://a.com, https://b.com',
    });
    expect(c.ALLOWED_ORIGINS).toEqual(['https://a.com', 'https://b.com']);
  });
});
