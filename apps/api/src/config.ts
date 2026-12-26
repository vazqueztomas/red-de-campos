import { z } from 'zod';

const csv = (v: string) =>
  v
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).default(3001),
  DATABASE_URL: z.string().url(),
  WEB_ORIGIN: z.string().url().default('http://localhost:3000'),
  // Orígenes permitidos para mutaciones (CSRF). Si no se define, solo WEB_ORIGIN.
  ALLOWED_ORIGINS: z.string().optional(),
  // off: no manda emails (MVP sin email). console: los escribe en .mail-outbox (dev/test).
  // resend: producción con dominio. smtp: Mailpit en el stack local.
  MAIL_DRIVER: z.enum(['off', 'console', 'resend', 'smtp']).default('console'),
  // Solo con MAIL_DRIVER=resend.
  RESEND_API_KEY: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  // Solo con MAIL_DRIVER=smtp (stack local con Mailpit; nunca en producción).
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(), // default 1025 (en deps)
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  // local: disco (dev/test). blob: Vercel Blob privado (producción). r2: S3/MinIO (stack local).
  STORAGE_DRIVER: z.enum(['local', 'blob', 'r2']).default('local'),
  // Vercel Blob (STORAGE_DRIVER=blob). Al conectar el store al proyecto, Vercel crea BLOB_STORE_ID
  // (credenciales OIDC, recomendado) o BLOB_READ_WRITE_TOKEN (token fijo). Hace falta uno de los dos.
  BLOB_STORE_ID: z.string().optional(),
  BLOB_READ_WRITE_TOKEN: z.string().optional(),
  TERMS_VERSION: z.string().default('2026-12'),
  MAIL_OUTBOX_DIR: z.string().default('.mail-outbox'),
  // Solo fuera de producción: sube el límite de logins por minuto por IP (e2e en CI loguea muchas veces).
  AUTH_LOGIN_MAX_PER_MINUTE: z.coerce.number().int().min(1).optional(),
  UPLOADS_DIR: z.string().default('.uploads'),
  // URL pública de la API (se usa para armar URLs firmadas del storage local).
  API_ORIGIN: z.string().url().default('http://localhost:3001'),
  // Secreto para firmar URLs del driver de storage local (solo desarrollo/test).
  // Credenciales S3/R2 (obligatorias con STORAGE_DRIVER=r2). Hoy solo para MinIO en el stack local.
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET: z.string().optional(),
  // Opcionales, solo local (MinIO). En producción no se definen.
  R2_ENDPOINT: z.string().url().optional(),
  R2_PUBLIC_ENDPOINT: z.string().url().optional(),
  R2_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  STORAGE_SIGNING_SECRET: z.string().default('dev-only-secret-change-me'),
  // Secreto con el que Vercel Cron llama a /v1/cron/daily (`Authorization: Bearer <CRON_SECRET>`).
  // Sin definir, el endpoint responde 401.
  CRON_SECRET: z.string().min(16).optional(),
  // Detrás de un proxy que pisa X-Forwarded-For (Vercel): `req.ip` sale de ese header.
  // El entry de Vercel (`src/vercel.ts`) lo pone en true; en Docker/local queda apagado.
  // Modo demo ("ver como" responsable o muestreador demo). Apagado por defecto; además del flag
  // hace falta que el email de la cuenta (verificado) esté en DEMO_ALLOWED_EMAILS.
  DEMO_MODE: z.enum(['on', 'off']).default('off'),
  DEMO_ALLOWED_EMAILS: z.string().optional(),
  // Clave secreta del modo demo: si está definida, la cuenta de la lista tiene que ingresarla una
  // vez (queda una cookie firmada). Sin clave, se exige el email verificado.
  DEMO_ACCESS_KEY: z.string().min(16).optional(),
  // Modo super admin (área /admin con estadísticas, usuarios, moderación y sistema). Apagado por
  // defecto. Hace falta que el email de la cuenta esté en SUPERADMIN_EMAILS y, con
  // SUPERADMIN_ACCESS_KEY, que la cuenta haya ingresado esa clave una vez. En producción la clave
  // es obligatoria: sin ella el modo queda apagado.
  SUPERADMIN_MODE: z.enum(['on', 'off']).default('off'),
  SUPERADMIN_EMAILS: z.string().optional(),
  SUPERADMIN_ACCESS_KEY: z.string().min(8).optional(),
  // Planificador de recorridos. Clave de ArcGIS SOLO para el servidor, con los privilegios de
  // ruteo (Routing y Origin-Destination Cost Matrix); no es la clave del mapa del navegador. Sin
  // ella las distancias son estimadas en línea recta.
  ARCGIS_ROUTING_API_KEY: z.string().min(20).optional(),
  // Pronóstico de lluvia: `metno` (MET Norway, CC BY 4.0, uso comercial permitido) o `off`.
  FORECAST_PROVIDER: z.enum(['metno', 'off']).default('metno'),
  // Índice verde (NDVI) satelital por lote: `earthsearch` (Sentinel-2 L2A, abierto y sin clave) u `off`.
  NDVI_PROVIDER: z.enum(['earthsearch', 'off']).default('earthsearch'),
  // Avisos push (Web Push, VAPID). Sin claves los avisos push quedan apagados (`GET /v1/push` →
  // `configured: false`). Generar con `pnpm --filter api push:keys`. `VAPID_SUBJECT`: `mailto:` o https.
  VAPID_PUBLIC_KEY: z.string().min(20).optional(),
  VAPID_PRIVATE_KEY: z.string().min(20).optional(),
  VAPID_SUBJECT: z.string().optional(),
  TRUST_PROXY: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
});

export type Config = Omit<
  z.infer<typeof EnvSchema>,
  'ALLOWED_ORIGINS' | 'DEMO_MODE' | 'DEMO_ALLOWED_EMAILS' | 'SUPERADMIN_MODE' | 'SUPERADMIN_EMAILS'
> & {
  ALLOWED_ORIGINS: string[];
  DEMO_MODE?: 'on' | 'off';
  /** Emails (en minúsculas) que pueden usar el modo demo. Vacío = nadie. */
  DEMO_ALLOWED_EMAILS?: string[];
  SUPERADMIN_MODE?: 'on' | 'off';
  /** Emails (en minúsculas) con acceso al modo super admin. Vacío = nadie. */
  SUPERADMIN_EMAILS?: string[];
};

/** Lee y valida el env; tira un Error legible si falta algo (falla al arrancar). */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Configuración inválida: ${detail}`);
  }
  if (parsed.data.STORAGE_DRIVER === 'r2') {
    const missing = [
      'R2_ACCOUNT_ID',
      'R2_ACCESS_KEY_ID',
      'R2_SECRET_ACCESS_KEY',
      'R2_BUCKET',
    ].filter((k) => !parsed.data[k as keyof typeof parsed.data]);
    if (missing.length) {
      throw new Error(`Configuración inválida: con STORAGE_DRIVER=r2 faltan ${missing.join(', ')}`);
    }
  }
  if (
    parsed.data.STORAGE_DRIVER === 'blob' &&
    !parsed.data.BLOB_STORE_ID &&
    !parsed.data.BLOB_READ_WRITE_TOKEN
  ) {
    throw new Error(
      'Configuración inválida: con STORAGE_DRIVER=blob falta BLOB_STORE_ID o BLOB_READ_WRITE_TOKEN (conectar el store de Vercel Blob al proyecto)',
    );
  }
  if (parsed.data.NODE_ENV === 'production') {
    // En producción los archivos van a Vercel Blob y los emails salen de verdad: nada de disco
    // local (en serverless no persiste) ni de bandeja en archivos. Única excepción: el stack local
    // de Docker, que corre con NODE_ENV=production y usa el driver S3 contra MinIO (R2_ENDPOINT).
    const s3Local = parsed.data.STORAGE_DRIVER === 'r2' && parsed.data.R2_ENDPOINT !== undefined;
    if (parsed.data.STORAGE_DRIVER !== 'blob' && !s3Local) {
      throw new Error(
        'Configuración inválida: con NODE_ENV=production STORAGE_DRIVER debe ser blob (r2 solo con R2_ENDPOINT, para MinIO en el stack local)',
      );
    }
    if (parsed.data.MAIL_DRIVER === 'console') {
      throw new Error(
        'Configuración inválida: con NODE_ENV=production MAIL_DRIVER no puede ser console (usar off, resend o smtp)',
      );
    }
  }
  if (parsed.data.MAIL_DRIVER === 'resend') {
    const missing = ['RESEND_API_KEY', 'MAIL_FROM'].filter(
      (k) => !parsed.data[k as keyof typeof parsed.data],
    );
    if (missing.length) {
      throw new Error(
        `Configuración inválida: con MAIL_DRIVER=resend faltan ${missing.join(', ')}`,
      );
    }
  }
  if (parsed.data.MAIL_DRIVER === 'smtp' && !parsed.data.SMTP_HOST) {
    throw new Error('Configuración inválida: con MAIL_DRIVER=smtp falta SMTP_HOST');
  }
  const { ALLOWED_ORIGINS, DEMO_ALLOWED_EMAILS, SUPERADMIN_EMAILS, ...rest } = parsed.data;
  return {
    ...rest,
    ALLOWED_ORIGINS: ALLOWED_ORIGINS ? csv(ALLOWED_ORIGINS) : [rest.WEB_ORIGIN],
    DEMO_ALLOWED_EMAILS: DEMO_ALLOWED_EMAILS
      ? csv(DEMO_ALLOWED_EMAILS).map((e) => e.toLowerCase())
      : [],
    SUPERADMIN_EMAILS: SUPERADMIN_EMAILS ? csv(SUPERADMIN_EMAILS).map((e) => e.toLowerCase()) : [],
  };
}
