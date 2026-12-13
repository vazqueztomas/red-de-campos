// Migra y siembra países/áreas (idempotente) antes de servir una versión nueva de la API.
// Lo usan el contenedor (docker/api-entrypoint.sh, al arrancar) y el build de Vercel
// (`pnpm db:deploy` dentro de `vercel-build`). Ver apps/api/DEPLOY-VERCEL.md.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb } from './client';
import { runMigrations } from './migrate';
import { seedGeo } from './seed-geo';

export type DeployPlan =
  { run: true; url: string; reason: string } | { run: false; reason: string };

/**
 * Decide si se migra y con qué conexión. Para Neon se prefiere `DATABASE_URL_UNPOOLED` (conexión
 * directa, sin PgBouncer): las migraciones usan sesión y DDL largos.
 * - Sin URL: no migra (se loguea y el build sigue).
 * - En Vercel: producción siempre; previews solo con `MIGRATE_PREVIEW=1` (tienen que tener su
 *   propia base, p. ej. una rama de Neon); `vercel dev`/development nunca.
 * - Fuera de Vercel (Docker, local): siempre.
 */
export function planDeploy(env: NodeJS.ProcessEnv): DeployPlan {
  const url = env.DATABASE_URL_UNPOOLED || env.DATABASE_URL;
  if (!url) return { run: false, reason: 'falta DATABASE_URL (y DATABASE_URL_UNPOOLED)' };
  const via = env.DATABASE_URL_UNPOOLED ? 'DATABASE_URL_UNPOOLED' : 'DATABASE_URL';
  if (env.VERCEL !== '1') return { run: true, url, reason: `fuera de Vercel, con ${via}` };
  if (env.VERCEL_ENV === 'production') return { run: true, url, reason: `producción, con ${via}` };
  if (env.VERCEL_ENV === 'preview') {
    return env.MIGRATE_PREVIEW === '1'
      ? { run: true, url, reason: `preview con MIGRATE_PREVIEW=1, con ${via}` }
      : {
          run: false,
          reason: 'preview sin MIGRATE_PREVIEW=1 (podría compartir la base de producción)',
        };
  }
  return { run: false, reason: `VERCEL_ENV=${env.VERCEL_ENV ?? '(vacío)'}` };
}

export async function deploy(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const plan = planDeploy(env);
  if (!plan.run) {
    console.log(`[db:deploy] se saltean migraciones y seed geo: ${plan.reason}`);
    return;
  }
  console.log(`[db:deploy] aplicando migraciones (${plan.reason})`);
  await runMigrations(plan.url);

  console.log('[db:deploy] sembrando países y áreas (idempotente)');
  const { db, pool } = createDb(plan.url, { max: 1 });
  try {
    await seedGeo(db);
  } finally {
    await pool.end();
  }
  console.log('[db:deploy] listo');
}

// `pnpm db:deploy` / entrypoint del contenedor
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await deploy();
}
