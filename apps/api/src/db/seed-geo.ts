import { sql } from 'drizzle-orm';
import type { Db } from './client';
import arAdminAreas from './data/ar-admin-areas.json';
import { adminAreas, countries } from './schema';

type ArProvince = { code: string; name: string; areas: Array<{ code: string; name: string }> };

const COUNTRIES = [
  { code: 'AR', name: 'Argentina', campaignStartMonth: 7 },
  { code: 'UY', name: 'Uruguay', campaignStartMonth: 7 },
  { code: 'PY', name: 'Paraguay', campaignStartMonth: 7 },
];

/**
 * Siembra países y las áreas administrativas de Argentina (JSON commiteado, sin red).
 * Idempotente: la clave es (country_code, level, code). No toca filas sin `code`.
 */
export async function seedGeo(db: Db): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.insert(countries).values(COUNTRIES).onConflictDoNothing();

    const target = [adminAreas.countryCode, adminAreas.level, adminAreas.code];
    const targetWhere = sql`${adminAreas.code} IS NOT NULL`;
    const provinces = arAdminAreas as ArProvince[];

    const provRows = await tx
      .insert(adminAreas)
      .values(provinces.map((p) => ({ countryCode: 'AR', level: 1, code: p.code, name: p.name })))
      .onConflictDoUpdate({ target, targetWhere, set: { name: sql`excluded.name` } })
      .returning({ id: adminAreas.id, code: adminAreas.code });
    const idByCode = new Map(provRows.map((r) => [r.code, r.id]));

    const deps = provinces.flatMap((p) =>
      p.areas.map((a) => ({
        countryCode: 'AR',
        level: 2,
        parentId: idByCode.get(p.code) as string,
        code: a.code,
        name: a.name,
      })),
    );
    for (let i = 0; i < deps.length; i += 500) {
      await tx
        .insert(adminAreas)
        .values(deps.slice(i, i + 500))
        .onConflictDoUpdate({
          target,
          targetWhere,
          set: { name: sql`excluded.name`, parentId: sql`excluded.parent_id` },
        });
    }
  });
}
