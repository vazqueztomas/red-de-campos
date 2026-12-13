import { describe, expect, it } from 'vitest';
import { buildTestApp } from './helpers';

describe('GET /v1/health', () => {
  it('responde ok y verifica la DB', async () => {
    const app = await buildTestApp();
    const res = await app.inject({ method: 'GET', url: '/v1/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, db: true });
    await app.close();
  });
});
