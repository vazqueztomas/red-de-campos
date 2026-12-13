import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as s from '../src/db/schema';
import { geoJson } from '../src/db/types/geography';
import { getTestDb, resetDb } from './helpers';

type Handle = Awaited<ReturnType<typeof getTestDb>>;
let h: Handle;
beforeAll(async () => {
  h = await getTestDb();
});
afterAll(async () => {
  await h.pool.end();
});
beforeEach(async () => {
  await resetDb(h.db);
});

async function seedCampo() {
  const { db } = h;
  await db.insert(s.countries).values({ code: 'AR', name: 'Argentina', campaignStartMonth: 7 });
  const [user] = await db
    .insert(s.users)
    .values({ email: 'a@b.com', passwordHash: 'x', nombre: 'A' })
    .returning();
  const [campo] = await db
    .insert(s.campos)
    .values({
      name: 'La Esperanza',
      countryCode: 'AR',
      localidad: 'Pergamino',
      location: { type: 'Point', coordinates: [-60.5, -33.9] },
      locationPublic: { type: 'Point', coordinates: [-60.51, -33.91] },
      superficieHa: 250,
      createdBy: user!.id,
    })
    .returning();
  return { user: user!, campo: campo! };
}

const TABLES = [
  'users', 'sessions', 'consents', 'email_tokens', 'countries', 'admin_areas', 'campos',
  'campo_members', 'access_requests', 'invitations', 'pluviometros', 'lluvias',
  'lluvia_acumulados', 'lotes', 'cultivos_campana', 'analisis_suelo', 'novedades', 'reportes',
  'notifications', 'usage_events',
]; // biome-ignore format: lista

const INDEXES = [
  'campos_location_public_gix', 'campos_location_gix', 'campos_name_trgm', 'lluvias_unq',
  'lotes_one_default', 'lluvia_acum_unq', 'cultivos_unq', 'access_requests_one_pending',
  'notifications_dedupe',
]; // biome-ignore format: lista

describe('esquema', () => {
  it('existen todas las tablas', async () => {
    const { rows } = await h.db.execute<{ tablename: string }>(
      sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
    );
    const names = rows.map((r) => r.tablename);
    for (const t of TABLES) expect(names, t).toContain(t);
  });

  it('existen los índices del plan', async () => {
    const { rows } = await h.db.execute<{ indexname: string }>(
      sql`SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`,
    );
    const names = rows.map((r) => r.indexname);
    for (const i of INDEXES) expect(names, i).toContain(i);
  });

  it('el check de mm existe y rechaza 600', async () => {
    const { user, campo } = await seedCampo();
    await expect(
      h.db
        .insert(s.lluvias)
        .values({ campoId: campo.id, fecha: '2026-03-05', mm: 600, createdBy: user.id }),
    ).rejects.toMatchObject({ cause: { code: '23514' } });
  });

  it('lluvia duplicada (mismo campo y fecha, sin pluviómetro) → 23505', async () => {
    const { user, campo } = await seedCampo();
    const row = { campoId: campo.id, fecha: '2026-03-05', mm: 10, createdBy: user.id };
    await h.db.insert(s.lluvias).values(row);
    await expect(h.db.insert(s.lluvias).values(row)).rejects.toMatchObject({
      cause: { code: '23505' },
    });
  });

  it('un solo lote default por campo', async () => {
    const { campo } = await seedCampo();
    await h.db.insert(s.lotes).values({ campoId: campo.id, name: 'Lote único', isDefault: true });
    await expect(
      h.db.insert(s.lotes).values({ campoId: campo.id, name: 'Otro', isDefault: true }),
    ).rejects.toMatchObject({ cause: { code: '23505' } });
    await h.db.insert(s.lotes).values({ campoId: campo.id, name: 'Otro', isDefault: false });
  });

  it('una sola solicitud pendiente por (campo, usuario)', async () => {
    const { user, campo } = await seedCampo();
    const row = { campoId: campo.id, userId: user.id };
    await h.db.insert(s.accessRequests).values(row);
    await expect(h.db.insert(s.accessRequests).values(row)).rejects.toMatchObject({
      cause: { code: '23505' },
    });
    await h.db.insert(s.accessRequests).values({ ...row, status: 'rejected' });
  });

  it('dedupe_key único solo cuando no es null', async () => {
    const { user } = await seedCampo();
    const base = { userId: user.id, type: 't' };
    await h.db.insert(s.notifications).values([base, base]);
    await h.db.insert(s.notifications).values({ ...base, dedupeKey: 'k' });
    await expect(
      h.db.insert(s.notifications).values({ ...base, dedupeKey: 'k' }),
    ).rejects.toMatchObject({
      cause: { code: '23505' },
    });
  });

  it('geography: se escribe con el customType y se lee con geoJson()', async () => {
    const { campo } = await seedCampo();
    const [row] = await h.db
      .select({ loc: geoJson(s.campos.location) })
      .from(s.campos)
      .where(sql`${s.campos.id} = ${campo.id}`);
    expect(row!.loc.type).toBe('Point');
    expect(row!.loc.coordinates[0]).toBeCloseTo(-60.5, 5);
    expect(row!.loc.coordinates[1]).toBeCloseTo(-33.9, 5);
  });

  it('immutable_unaccent ignora tildes', async () => {
    const { rows } = await h.db.execute<{ r: string }>(
      sql`SELECT immutable_unaccent('La Unión') AS r`,
    );
    expect(rows[0]!.r).toBe('La Union');
  });
});
