import { AdminAreasQuery } from '@campos/shared/geo';
import { and, asc, eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { adminAreas, countries } from '../../db/schema';

const routes: FastifyPluginAsync = async (app) => {
  // GET /v1/countries
  app.get('/countries', async () => {
    const rows = await app.db
      .select({
        code: countries.code,
        name: countries.name,
        campaignStartMonth: countries.campaignStartMonth,
      })
      .from(countries)
      .orderBy(asc(countries.name));
    return { items: rows };
  });

  // GET /v1/admin-areas?country=&level=&parent=
  app.get('/admin-areas', async (req) => {
    const q = AdminAreasQuery.parse(req.query);
    const rows = await app.db
      .select({
        id: adminAreas.id,
        countryCode: adminAreas.countryCode,
        level: adminAreas.level,
        parentId: adminAreas.parentId,
        name: adminAreas.name,
      })
      .from(adminAreas)
      .where(
        and(
          eq(adminAreas.countryCode, q.country),
          eq(adminAreas.level, q.level),
          q.parent ? eq(adminAreas.parentId, q.parent) : undefined,
        ),
      );
    rows.sort((a, b) => a.name.localeCompare(b.name, 'es'));
    return { items: rows };
  });
};

export default routes;
