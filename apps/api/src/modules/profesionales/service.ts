import type {
  PerfilProfesionalInput as PerfilInputSchema,
  PerfilPropio,
  Profesional,
  ProfesionalesPage,
  ProfesionalesQuery,
  ProfesionalTipo,
} from '@campos/shared/profesionales';
import { and, asc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db } from '../../db/client';
import { adminAreas, campoMembers, campos, perfilesProfesionales, users } from '../../db/schema';
import { AppError } from '../../http/errors';
import { campoIsDemoSql, DEMO_EMAIL_DOMAIN, isDemoEmail } from '../demo/scope';

export const PAGE_SIZE = 20;

/**
 * Campos distintos donde cada persona tuvo acceso de otro responsable (sin demo), y los partidos de
 * esos campos. Solo conteos y nombres de partidos: nunca nombre ni ubicación de un campo.
 */
export async function camposVisitadosDe(
  db: Db,
  userIds: string[],
): Promise<Map<string, { n: number; partidos: string[] }>> {
  const out = new Map<string, { n: number; partidos: string[] }>();
  if (userIds.length === 0) return out;
  const rows = await db
    .select({
      userId: campoMembers.userId,
      campoId: campoMembers.campoId,
      partido: adminAreas.name,
    })
    .from(campoMembers)
    .innerJoin(campos, eq(campos.id, campoMembers.campoId))
    .leftJoin(adminAreas, eq(adminAreas.id, campos.area2Id))
    .where(
      and(
        inArray(campoMembers.userId, userIds),
        ne(campoMembers.role, 'responsable'),
        sql`NOT ${campoIsDemoSql()}`,
      ),
    );
  const camposPor = new Map<string, Set<string>>();
  const partidosPor = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!camposPor.has(r.userId)) camposPor.set(r.userId, new Set());
    camposPor.get(r.userId)?.add(r.campoId);
    if (r.partido) {
      if (!partidosPor.has(r.userId)) partidosPor.set(r.userId, new Set());
      partidosPor.get(r.userId)?.add(r.partido);
    }
  }
  for (const id of userIds) {
    out.set(id, {
      n: camposPor.get(id)?.size ?? 0,
      partidos: [...(partidosPor.get(id) ?? [])].sort((a, b) => a.localeCompare(b, 'es')),
    });
  }
  return out;
}

export async function getPerfilPropio(db: Db, userId: string): Promise<PerfilPropio> {
  const [row] = await db
    .select()
    .from(perfilesProfesionales)
    .where(eq(perfilesProfesionales.userId, userId));
  const [user] = await db
    .select({ actividad: users.actividad })
    .from(users)
    .where(eq(users.id, userId));
  const visitados = (await camposVisitadosDe(db, [userId])).get(userId);
  let countryCode: string | null = null;
  if (row?.area1Id) {
    const [a] = await db
      .select({ c: adminAreas.countryCode })
      .from(adminAreas)
      .where(eq(adminAreas.id, row.area1Id));
    countryCode = a?.c ?? null;
  }
  const actividad = user?.actividad ?? 'otro';
  return {
    visible: row?.visible ?? false,
    moderado: !!row?.moderatedHiddenAt,
    tipo: ((row?.tipo as ProfesionalTipo | undefined) ??
      (actividad === 'productor' ? 'otro' : actividad)) as ProfesionalTipo,
    especialidades: row?.especialidades ?? [],
    bio: row?.bio ?? '',
    countryCode,
    area1Id: row?.area1Id ?? null,
    area2Ids: row?.area2Ids ?? [],
    camposVisitados: visitados?.n ?? 0,
  };
}

export async function savePerfilPropio(
  db: Db,
  userId: string,
  input: z.output<typeof PerfilInputSchema>,
  now: Date,
): Promise<PerfilPropio> {
  // Las zonas tienen que existir y el partido tiene que colgar de la provincia elegida.
  if (input.area1Id) {
    const [a1] = await db
      .select({ id: adminAreas.id })
      .from(adminAreas)
      .where(and(eq(adminAreas.id, input.area1Id), eq(adminAreas.level, 1)));
    if (!a1) throw new AppError('invalid_area', 400, 'La provincia no existe');
  }
  const area2Ids = input.area1Id ? [...new Set(input.area2Ids)] : [];
  if (area2Ids.length > 0) {
    const found = await db
      .select({ id: adminAreas.id })
      .from(adminAreas)
      .where(
        and(
          inArray(adminAreas.id, area2Ids),
          eq(adminAreas.level, 2),
          eq(adminAreas.parentId, input.area1Id as string),
        ),
      );
    if (found.length !== area2Ids.length) {
      throw new AppError('invalid_area', 400, 'Algún partido no corresponde a la provincia');
    }
  }
  const values = {
    visible: input.visible,
    tipo: input.tipo,
    especialidades: [...new Set(input.especialidades)],
    bio: input.bio,
    area1Id: input.area1Id,
    area2Ids,
    updatedAt: now,
  };
  await db
    .insert(perfilesProfesionales)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: perfilesProfesionales.userId, set: values });
  return getPerfilPropio(db, userId);
}

const visibleSql = (viewer: { id: string; email: string }) => {
  const demoLike = `%@${DEMO_EMAIL_DOMAIN}`;
  return and(
    eq(perfilesProfesionales.visible, true),
    isNull(perfilesProfesionales.moderatedHiddenAt),
    isNull(users.suspendedAt),
    ne(users.id, viewer.id),
    isDemoEmail(viewer.email)
      ? sql`${users.email} LIKE ${demoLike}`
      : sql`${users.email} NOT LIKE ${demoLike}`,
  );
};

async function armar(
  db: Db,
  rows: Array<{
    id: string;
    nombre: string;
    empresa: string | null;
    tipo: string;
    especialidades: string[];
    bio: string;
    area1Id: string | null;
    area2Ids: string[];
  }>,
): Promise<Profesional[]> {
  const ids = rows.map((r) => r.id);
  const visitados = await camposVisitadosDe(db, ids);
  const areaIds = [
    ...new Set(rows.flatMap((r) => [...(r.area1Id ? [r.area1Id] : []), ...r.area2Ids])),
  ];
  const areas = areaIds.length
    ? await db
        .select({ id: adminAreas.id, name: adminAreas.name, level: adminAreas.level })
        .from(adminAreas)
        .where(inArray(adminAreas.id, areaIds))
    : [];
  const areaPor = new Map(areas.map((a) => [a.id, a]));
  return rows.map((r) => ({
    id: r.id,
    nombre: r.nombre,
    empresa: r.empresa,
    tipo: r.tipo as ProfesionalTipo,
    especialidades: r.especialidades,
    bio: r.bio,
    zonas: [...(r.area1Id ? [r.area1Id] : []), ...r.area2Ids]
      .map((id) => areaPor.get(id))
      .filter((a): a is NonNullable<typeof a> => !!a),
    camposVisitados: visitados.get(r.id)?.n ?? 0,
    partidosVisitados: visitados.get(r.id)?.partidos ?? [],
  }));
}

const selectCols = {
  id: users.id,
  nombre: users.nombre,
  empresa: users.empresa,
  tipo: perfilesProfesionales.tipo,
  especialidades: perfilesProfesionales.especialidades,
  bio: perfilesProfesionales.bio,
  area1Id: perfilesProfesionales.area1Id,
  area2Ids: perfilesProfesionales.area2Ids,
};

export async function listProfesionales(
  db: Db,
  viewer: { id: string; email: string },
  q: ProfesionalesQuery,
): Promise<ProfesionalesPage> {
  const offset = Math.max(0, Number.parseInt(q.cursor ?? '0', 10) || 0);
  const term = q.q?.trim();
  const where = and(
    visibleSql(viewer),
    q.tipo ? eq(perfilesProfesionales.tipo, q.tipo) : undefined,
    q.area1Id ? eq(perfilesProfesionales.area1Id, q.area1Id) : undefined,
    q.area2Id ? sql`${q.area2Id}::uuid = ANY(${perfilesProfesionales.area2Ids})` : undefined,
    term
      ? or(
          sql`immutable_unaccent(lower(${users.nombre})) LIKE '%' || immutable_unaccent(lower(${term})) || '%'`,
          sql`immutable_unaccent(lower(coalesce(${users.empresa}, ''))) LIKE '%' || immutable_unaccent(lower(${term})) || '%'`,
          sql`immutable_unaccent(lower(array_to_string(${perfilesProfesionales.especialidades}, ' '))) LIKE '%' || immutable_unaccent(lower(${term})) || '%'`,
        )
      : undefined,
  );
  const rows = await db
    .select(selectCols)
    .from(perfilesProfesionales)
    .innerJoin(users, eq(users.id, perfilesProfesionales.userId))
    .where(where)
    .orderBy(asc(sql`lower(${users.nombre})`), asc(users.id))
    .limit(PAGE_SIZE + 1)
    .offset(offset);
  const page = rows.slice(0, PAGE_SIZE);
  return {
    profesionales: await armar(db, page),
    nextCursor: rows.length > PAGE_SIZE ? String(offset + PAGE_SIZE) : null,
  };
}

export async function getProfesional(
  db: Db,
  viewer: { id: string; email: string },
  userId: string,
): Promise<Profesional> {
  const [row] = await db
    .select(selectCols)
    .from(perfilesProfesionales)
    .innerJoin(users, eq(users.id, perfilesProfesionales.userId))
    .where(and(visibleSql(viewer), eq(users.id, userId)));
  if (!row) throw new AppError('not_found', 404, 'Profesional no encontrado');
  return (await armar(db, [row]))[0] as Profesional;
}
