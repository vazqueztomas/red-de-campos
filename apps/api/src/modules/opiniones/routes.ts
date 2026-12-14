import { UuidSchema } from '@campos/shared/ids';
import {
  CreateOpinionInput,
  ListOpinionesQuery,
  type OpinionesResponse,
  UpdateOpinionInput,
} from '@campos/shared/opiniones';
import { and, count, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { opiniones, users } from '../../db/schema';
import { AppError } from '../../http/errors';
import { createRateLimiter } from '../auth/rate-limit';
import { isDemoEmail } from '../demo/scope';
import { audit } from '../superadmin/audit';
import { requireSuperAdmin } from '../superadmin/gate';

const PAGE_SIZE = 30;

const routes: FastifyPluginAsync = async (app) => {
  const sendLimit = createRateLimiter(app, {
    name: 'opinion',
    max: 5,
    windowMs: 3600_000,
    message: 'Mandaste varias opiniones seguidas. Probá de nuevo más tarde.',
  });

  // POST /v1/opiniones: con o sin sesión. Idempotente por `clientId` (la cola sin conexión reenvía).
  app.post('/opiniones', async (req, reply) => {
    const input = CreateOpinionInput.parse(req.body);
    const user = req.user;
    // Campo trampa: un robot lo completa; se responde "ok" sin guardar nada.
    if (input.sitio) return reply.status(201).send({ ok: true });
    // Las cuentas demo no ensucian las opiniones reales.
    if (user && isDemoEmail(user.email)) return reply.status(201).send({ ok: true });

    await sendLimit.hit(user ? user.id : req.ip);
    const mensaje = input.mensaje?.trim() || null;
    const contacto = input.contactoOk ? input.contacto?.trim() || null : null;
    await app.db
      .insert(opiniones)
      .values({
        clientId: input.clientId,
        userId: user?.id ?? null,
        puntaje: input.puntaje,
        tipo: input.tipo,
        mensaje,
        contactoOk: input.contactoOk,
        contacto,
        pantalla: input.pantalla || null,
        version: input.version || null,
        createdAt: app.clock.now(),
      })
      .onConflictDoNothing({ target: opiniones.clientId });
    return reply.status(201).send({ ok: true });
  });

  // GET /v1/superadmin/opiniones?leida=si|no&tipo&puntaje&page
  app.get('/superadmin/opiniones', async (req): Promise<OpinionesResponse> => {
    requireSuperAdmin(req);
    const q = ListOpinionesQuery.parse(req.query);
    const where = and(
      q.leida === 'si' ? isNotNull(opiniones.leidaAt) : undefined,
      q.leida === 'no' ? isNull(opiniones.leidaAt) : undefined,
      q.tipo ? eq(opiniones.tipo, q.tipo) : undefined,
      q.puntaje ? eq(opiniones.puntaje, q.puntaje) : undefined,
    );
    const rows = await app.db
      .select({
        id: opiniones.id,
        puntaje: opiniones.puntaje,
        tipo: opiniones.tipo,
        mensaje: opiniones.mensaje,
        contactoOk: opiniones.contactoOk,
        contacto: opiniones.contacto,
        pantalla: opiniones.pantalla,
        version: opiniones.version,
        leidaAt: opiniones.leidaAt,
        createdAt: opiniones.createdAt,
        userId: users.id,
        userNombre: users.nombre,
        userEmail: users.email,
      })
      .from(opiniones)
      .leftJoin(users, eq(users.id, opiniones.userId))
      .where(where)
      .orderBy(desc(opiniones.createdAt), desc(opiniones.id))
      .limit(PAGE_SIZE)
      .offset((q.page - 1) * PAGE_SIZE);
    const [{ n }] = (await app.db.select({ n: count() }).from(opiniones).where(where)) as [
      { n: number },
    ];
    // Resumen sobre TODAS las opiniones (no depende de los filtros).
    const [res] = (await app.db
      .select({
        total: count(),
        sinLeer: sql<number>`count(*) filter (where ${opiniones.leidaAt} is null)::int`,
        promedio: sql<string | null>`round(avg(${opiniones.puntaje})::numeric, 2)`,
        p1: sql<number>`count(*) filter (where ${opiniones.puntaje} = 1)::int`,
        p2: sql<number>`count(*) filter (where ${opiniones.puntaje} = 2)::int`,
        p3: sql<number>`count(*) filter (where ${opiniones.puntaje} = 3)::int`,
        p4: sql<number>`count(*) filter (where ${opiniones.puntaje} = 4)::int`,
        p5: sql<number>`count(*) filter (where ${opiniones.puntaje} = 5)::int`,
      })
      .from(opiniones)) as [
      {
        total: number;
        sinLeer: number;
        promedio: string | null;
        p1: number;
        p2: number;
        p3: number;
        p4: number;
        p5: number;
      },
    ];
    return {
      items: rows.map((r) => ({
        id: r.id,
        puntaje: r.puntaje,
        tipo: r.tipo as OpinionesResponse['items'][number]['tipo'],
        mensaje: r.mensaje,
        contactoOk: r.contactoOk,
        contacto: r.contacto,
        pantalla: r.pantalla,
        version: r.version,
        leidaAt: r.leidaAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
        autor: r.userId
          ? { id: r.userId, nombre: r.userNombre ?? '', email: r.userEmail ?? '' }
          : null,
      })),
      total: n,
      page: q.page,
      pageSize: PAGE_SIZE,
      resumen: {
        total: res.total,
        sinLeer: res.sinLeer,
        promedio: res.promedio === null ? null : Number(res.promedio),
        porPuntaje: { '1': res.p1, '2': res.p2, '3': res.p3, '4': res.p4, '5': res.p5 },
      },
    };
  });

  // PATCH /v1/superadmin/opiniones/:id { leida }
  app.patch('/superadmin/opiniones/:id', async (req) => {
    const admin = requireSuperAdmin(req);
    const { id } = z.object({ id: UuidSchema }).parse(req.params);
    const { leida } = UpdateOpinionInput.parse(req.body);
    const [row] = await app.db
      .update(opiniones)
      .set({ leidaAt: leida ? app.clock.now() : null })
      .where(eq(opiniones.id, id))
      .returning({ id: opiniones.id, leidaAt: opiniones.leidaAt });
    if (!row) throw new AppError('not_found', 404, 'Opinión no encontrada');
    await audit(app, req, admin.id, {
      action: leida ? 'opinion_leida' : 'opinion_no_leida',
      targetType: 'opinion',
      targetId: id,
    });
    return { id: row.id, leidaAt: row.leidaAt?.toISOString() ?? null };
  });
};

export default routes;
