// No se llama index.ts: @fastify/autoload cargaría solo ese archivo e ignoraría routes.ts.
import { and, gt, inArray, isNull, or } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { campoMembers, campos, pushSubscriptions } from '../../db/schema';
import { selectCampos } from '../campos/queries';
import { LABORES_CRON, LABORES_DAILY, runLaboresAvisos } from '../labores/avisos';
import { notify } from '../notifications/notify';
import { tramosDeCelda } from '../pronostico/service';
import { lluviaPrevista } from '../recorrido/providers';
import { RESUMEN_CRON, RESUMEN_DAILY, runResumenSemanalAvisos } from '../resumen-semanal/avisos';
import { SEND_PUSH, type SendPushJob } from './enqueue';
import { createWebPushSender, type PushSender } from './sender';
import { deliverPush, getPreferences } from './service';

export { enqueuePush, SEND_PUSH } from './enqueue';

export const PRONOSTICO_DAILY = 'push_pronostico';
/** Informativo: el disparo real es `jobs.runDaily()` (Vercel Cron, una vez por día). */
const PRONOSTICO_CRON = '0 11 * * *';
/** Lluvia prevista a 3 días (mm) desde la que se avisa. Mismo umbral que el planificador. */
export const UMBRAL_MM = 10;
const MAX_CAMPOS_POR_PERSONA = 20;

type PushApp = FastifyInstance;

export interface PronosticoResult {
  users: number;
  notified: number;
}

/**
 * Un resumen por persona y por día: los campos con acceso vigente donde se esperan ≥ 10 mm en las
 * próximas 72 h. Solo a quienes activaron avisos en algún dispositivo (y no apagaron "pronóstico").
 * Usa la ubicación PÚBLICA del campo (nunca la exacta) y el caché de pronósticos compartido.
 */
export async function runPronosticoAvisos(app: PushApp): Promise<PronosticoResult> {
  const fp = app.recorrido.forecast;
  if (!fp) return { users: 0, notified: 0 };
  const now = app.clock.now();
  const day = now.toISOString().slice(0, 10);

  const subs = await app.db
    .selectDistinct({ userId: pushSubscriptions.userId })
    .from(pushSubscriptions);
  const userIds: string[] = [];
  for (const { userId } of subs) {
    if ((await getPreferences(app.db, userId)).pronostico) userIds.push(userId);
  }
  if (userIds.length === 0) return { users: 0, notified: 0 };

  const memberships = await app.db
    .select({ userId: campoMembers.userId, campoId: campoMembers.campoId })
    .from(campoMembers)
    .where(
      and(
        inArray(campoMembers.userId, userIds),
        or(isNull(campoMembers.expiresAt), gt(campoMembers.expiresAt, now)),
      ),
    );
  const campoIds = [...new Set(memberships.map((m) => m.campoId))];
  if (campoIds.length === 0) return { users: userIds.length, notified: 0 };

  const rows = await selectCampos(app.db).where(
    and(isNull(campos.deletedAt), inArray(campos.id, campoIds)),
  );
  const stops = rows.map((r) => ({
    id: r.id,
    name: r.name,
    pub: { lng: r.locationPublic.coordinates[0], lat: r.locationPublic.coordinates[1] },
  }));
  // Una consulta por celda de 0,1° (caché de 3 h compartido con el planificador de recorridos).
  const celdas = new Map<string, { lat: number; lng: number }>();
  for (const st of stops) {
    const c = fp.celdaDe(st.pub);
    celdas.set(`${c.lat},${c.lng}`, c);
  }
  const tramos = new Map<string, Awaited<ReturnType<typeof tramosDeCelda>>>();
  for (const [k, c] of celdas) tramos.set(k, await tramosDeCelda(app, fp, c, now));
  const mmDe = new Map(
    stops.map((st) => {
      const c = fp.celdaDe(st.pub);
      const t = tramos.get(`${c.lat},${c.lng}`);
      return [st.id, t ? lluviaPrevista(t, now, 72) : null] as const;
    }),
  );
  const nameDe = new Map(stops.map((s) => [s.id, s.name]));

  let notified = 0;
  for (const userId of userIds) {
    const lluvia = memberships
      .filter((m) => m.userId === userId)
      .slice(0, MAX_CAMPOS_POR_PERSONA)
      .map((m) => ({ campoId: m.campoId, mm: mmDe.get(m.campoId) ?? null }))
      .filter((c): c is { campoId: string; mm: number } => c.mm !== null && c.mm >= UMBRAL_MM)
      .sort((a, b) => b.mm - a.mm);
    if (lluvia.length === 0) continue;
    const resumen = `${lluvia
      .slice(0, 3)
      .map((c) => `${nameDe.get(c.campoId) ?? 'Campo'} (${Math.round(c.mm)} mm)`)
      .join(', ')}${lluvia.length > 3 ? ` y ${lluvia.length - 3} más` : ''} en los próximos 3 días`;
    const inserted = await notify(
      app.db,
      userId,
      'pronostico_lluvia',
      {
        resumen,
        fuente: fp.fuente.nombre,
        campos: lluvia.map((c) => ({
          campoId: c.campoId,
          campoName: nameDe.get(c.campoId) ?? '',
          mm3d: Math.round(c.mm),
        })),
      },
      `pronostico:${userId}:${day}`,
    );
    if (inserted) notified++;
  }
  return { users: userIds.length, notified };
}

/**
 * Registra el procesador de `send_push` y el cron diario de pronóstico. Lo invoca el punto de
 * entrada (`server.ts` o el de Vercel). Sin claves VAPID no registra nada: `notify()` igual
 * encola, pero esos jobs quedan pendientes hasta el purgado y no se envía nada.
 */
export async function registerPush(
  app: PushApp,
  opts: { sender?: PushSender | null } = {},
): Promise<void> {
  // El aviso de labores también va a la campanita, así que no depende de las claves VAPID.
  await app.jobs.schedule(LABORES_DAILY, LABORES_CRON, async () => {
    await runLaboresAvisos(app);
  });
  // El resumen semanal también va a la campanita (y por push si hay dispositivos).
  await app.jobs.schedule(RESUMEN_DAILY, RESUMEN_CRON, async () => {
    await runResumenSemanalAvisos(app);
  });
  const sender = opts.sender === undefined ? createWebPushSender(app.config) : opts.sender;
  if (!sender) return;
  await app.jobs.work<SendPushJob>(SEND_PUSH, async (job) => {
    await deliverPush(app.db, sender, job, app.clock.now());
  });
  await app.jobs.schedule(PRONOSTICO_DAILY, PRONOSTICO_CRON, async () => {
    await runPronosticoAvisos(app);
  });
}
