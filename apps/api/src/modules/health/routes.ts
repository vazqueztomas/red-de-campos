import { sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';

const routes: FastifyPluginAsync = async (app) => {
  app.get('/health', async () => {
    await app.db.execute(sql`SELECT 1`);
    return { ok: true, db: true };
  });
};

export default routes;
