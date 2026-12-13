import { describe, expect, it } from 'vitest';
import { planDeploy } from '../../src/db/prestart';

const pooled = 'postgres://u:p@ep-x-pooler.neon.tech/db';
const direct = 'postgres://u:p@ep-x.neon.tech/db';

describe('planDeploy (migraciones en el deploy)', () => {
  it('sin DATABASE_URL no migra y lo dice', () => {
    const p = planDeploy({ VERCEL: '1', VERCEL_ENV: 'production' });
    expect(p).toEqual({ run: false, reason: expect.stringMatching(/DATABASE_URL/) });
  });

  it('en producción de Vercel migra con la conexión directa si está', () => {
    const p = planDeploy({
      VERCEL: '1',
      VERCEL_ENV: 'production',
      DATABASE_URL: pooled,
      DATABASE_URL_UNPOOLED: direct,
    });
    expect(p).toMatchObject({ run: true, url: direct });
  });

  it('sin DATABASE_URL_UNPOOLED usa DATABASE_URL', () => {
    const p = planDeploy({ VERCEL: '1', VERCEL_ENV: 'production', DATABASE_URL: pooled });
    expect(p).toMatchObject({ run: true, url: pooled });
  });

  it('en previews solo migra con MIGRATE_PREVIEW=1', () => {
    const env = { VERCEL: '1', VERCEL_ENV: 'preview', DATABASE_URL: pooled };
    expect(planDeploy(env).run).toBe(false);
    expect(planDeploy({ ...env, MIGRATE_PREVIEW: '1' }).run).toBe(true);
  });

  it('en development de Vercel no migra', () => {
    expect(planDeploy({ VERCEL: '1', VERCEL_ENV: 'development', DATABASE_URL: pooled }).run).toBe(
      false,
    );
  });

  it('fuera de Vercel (contenedor) siempre migra', () => {
    expect(planDeploy({ DATABASE_URL: direct })).toMatchObject({ run: true, url: direct });
  });
});
