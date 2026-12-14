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

describe('loadConfig en producción', () => {
  const r2 = {
    STORAGE_DRIVER: 'r2',
    R2_ACCOUNT_ID: 'a',
    R2_ACCESS_KEY_ID: 'b',
    R2_SECRET_ACCESS_KEY: 'c',
    R2_BUCKET: 'd',
  };
  const blob = { STORAGE_DRIVER: 'blob', BLOB_STORE_ID: 'store_x' };
  const prod = { DATABASE_URL: 'postgres://u:p@h/d', NODE_ENV: 'production' };
  const resend = { MAIL_DRIVER: 'resend', RESEND_API_KEY: 're_x', MAIL_FROM: 'a@b.com' };

  it('exige STORAGE_DRIVER=blob (el default local no vale, R2 real tampoco)', () => {
    expect(() => loadConfig({ ...prod, ...resend })).toThrow(/STORAGE_DRIVER debe ser blob/);
    expect(() => loadConfig({ ...prod, ...resend, STORAGE_DRIVER: 'local' })).toThrow(/blob/);
    expect(() => loadConfig({ ...prod, ...resend, ...r2 })).toThrow(/blob/);
  });

  it('rechaza MAIL_DRIVER=console (también por default)', () => {
    expect(() => loadConfig({ ...prod, ...blob })).toThrow(/MAIL_DRIVER no puede ser console/);
    expect(() => loadConfig({ ...prod, ...blob, MAIL_DRIVER: 'console' })).toThrow(/console/);
  });

  it('acepta la config de Vercel (resend + Blob)', () => {
    const c = loadConfig({ ...prod, ...blob, ...resend });
    expect(c.STORAGE_DRIVER).toBe('blob');
    expect(c.MAIL_DRIVER).toBe('resend');
  });

  it('acepta la del stack local (smtp a Mailpit + R2 sobre MinIO)', () => {
    const c = loadConfig({
      ...prod,
      ...r2,
      R2_ENDPOINT: 'http://minio:9000',
      R2_PUBLIC_ENDPOINT: 'http://localhost:9000',
      R2_FORCE_PATH_STYLE: 'true',
      MAIL_DRIVER: 'smtp',
      SMTP_HOST: 'mailpit',
      SMTP_PORT: '1025',
    });
    expect(c.MAIL_DRIVER).toBe('smtp');
    expect(c.R2_FORCE_PATH_STYLE).toBe(true);
  });

  it('con MAIL_DRIVER=resend exige RESEND_API_KEY y MAIL_FROM', () => {
    expect(() => loadConfig({ ...prod, ...blob, MAIL_DRIVER: 'resend' })).toThrow(
      /RESEND_API_KEY, MAIL_FROM/,
    );
  });

  it('fuera de producción sigue permitiendo storage local y mailer console', () => {
    const c = loadConfig({ DATABASE_URL: 'postgres://u:p@h/d', NODE_ENV: 'development' });
    expect(c.STORAGE_DRIVER).toBe('local');
    expect(c.MAIL_DRIVER).toBe('console');
  });

  it('TRUST_PROXY es opcional y booleano', () => {
    expect(loadConfig({ DATABASE_URL: 'postgres://u:p@h/d' }).TRUST_PROXY).toBeUndefined();
    expect(
      loadConfig({ DATABASE_URL: 'postgres://u:p@h/d', TRUST_PROXY: 'true' }).TRUST_PROXY,
    ).toBe(true);
  });

  it('SUPERADMIN_ACCESS_KEY admite claves cortas (mínimo 8) pero no menos', () => {
    const base = { DATABASE_URL: 'postgres://u:p@h/d' };
    expect(loadConfig({ ...base, SUPERADMIN_ACCESS_KEY: '12345678' }).SUPERADMIN_ACCESS_KEY).toBe(
      '12345678',
    );
    expect(() => loadConfig({ ...base, SUPERADMIN_ACCESS_KEY: '1234567' })).toThrow();
  });
});
