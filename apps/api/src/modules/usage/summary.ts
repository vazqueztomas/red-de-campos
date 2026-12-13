import { and, countDistinct, desc, eq, gte, lt, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { usageEvents, users } from '../../db/schema';

/** `hasta` es exclusivo. */
export async function usageSummary(db: Db, desde: Date, hasta: Date) {
  const inRange = and(gte(usageEvents.createdAt, desde), lt(usageEvents.createdAt, hasta));

  const [activos] = await db
    .select({ n: countDistinct(usageEvents.userId) })
    .from(usageEvents)
    .where(inRange);

  const [aprobados] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(usageEvents)
    .where(and(inRange, eq(usageEvents.type, 'acceso_aprobado')));

  const porActividad = await db
    .select({ actividad: users.actividad, fichasVistas: sql<number>`count(*)::int` })
    .from(usageEvents)
    .innerJoin(users, eq(users.id, usageEvents.userId))
    .where(and(inRange, eq(usageEvents.type, 'ficha_vista')))
    .groupBy(users.actividad)
    .orderBy(desc(sql`count(*)`));

  const porProfesional = await db
    .select({
      userId: users.id,
      nombre: users.nombre,
      actividad: users.actividad,
      camposAccedidos: sql<number>`count(distinct ${usageEvents.campoId})::int`,
    })
    .from(usageEvents)
    .innerJoin(users, eq(users.id, usageEvents.userId))
    .where(and(inRange, eq(usageEvents.type, 'ficha_vista')))
    .groupBy(users.id, users.nombre, users.actividad)
    .orderBy(desc(sql`count(distinct ${usageEvents.campoId})`), users.nombre);

  return {
    desde: desde.toISOString(),
    hasta: hasta.toISOString(),
    usuariosActivos: Number(activos?.n ?? 0),
    accesosAprobados: Number(aprobados?.n ?? 0),
    fichasVistasPorActividad: porActividad,
    camposAccedidosPorProfesional: porProfesional,
  };
}
