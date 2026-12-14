import { randomBytes, randomUUID } from 'node:crypto';
import { campanaDe } from '@campos/shared/campana';
import type { CreateCampoInput } from '@campos/shared/campos';
import { DEMO_EMAIL_DOMAIN, type DemoPersona } from '@campos/shared/demo';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Db } from '../../db/client';
import {
  accessRequests,
  adminAreas,
  analisisSuelo,
  campoMembers,
  campos,
  consents,
  lotes,
  notifications,
  novedades,
  users,
} from '../../db/schema';
import { hashPassword } from '../auth/password';
import { createCampo } from '../campos/service';
import { createPluviometro, upsertLluvia } from '../lluvias/service';
import { createCultivo, createLote } from '../lotes/service';

const DAY = 86_400_000;

export const DEMO_PERSONAS: Record<
  DemoPersona,
  { email: string; nombre: string; actividad: 'productor' | 'muestreador'; descripcion: string }
> = {
  responsable: {
    email: `responsable@${DEMO_EMAIL_DOMAIN}`,
    nombre: 'Laura Demo',
    actividad: 'productor',
    descripcion:
      'Dueña de 3 campos demo: carga lluvias, lotes, cultivos y suelo, y decide las solicitudes de acceso.',
  },
  muestreador: {
    email: `muestreador@${DEMO_EMAIL_DOMAIN}`,
    nombre: 'Martín Demo',
    actividad: 'muestreador',
    descripcion:
      'Muestreador: tiene acceso de lector a dos campos cercanos (uno vence en 3 días), una solicitud pendiente en otro y ninguno en el cuarto.',
  },
};

/** Campos demo, todos de la responsable demo. */
const DEMO_CAMPOS = [
  {
    key: 'grande',
    name: 'La Demo Grande',
    localidad: 'Pergamino',
    area2: 'Pergamino',
    lat: -33.85,
    lng: -60.62,
    superficieHa: 420,
    modoLotes: true,
  },
  {
    key: 'ensayo',
    name: 'El Ensayo (demo)',
    localidad: 'Rojas',
    area2: 'Rojas',
    lat: -34.2,
    lng: -60.73,
    superficieHa: 150,
    modoLotes: false,
  },
  {
    key: 'cerrado',
    name: 'Campo Cerrado (demo)',
    localidad: 'Salto',
    area2: 'Salto',
    lat: -34.29,
    lng: -60.25,
    superficieHa: 260,
    modoLotes: false,
  },
  {
    // Cerca de La Demo Grande (unos 12 km): permite probar el orden de las paradas en /recorrido.
    key: 'chica',
    name: 'La Demo Chica',
    localidad: 'Pergamino',
    area2: 'Pergamino',
    lat: -33.93,
    lng: -60.52,
    superficieHa: 90,
    modoLotes: false,
  },
] as const;

/** PRNG determinístico (mulberry32): los datos demo salen siempre iguales. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

function rect(lat: number, lng: number, dLat: number, dLng: number) {
  const ring: Array<[number, number]> = [
    [lng, lat],
    [lng + dLng, lat],
    [lng + dLng, lat + dLat],
    [lng, lat + dLat],
    [lng, lat],
  ];
  return { type: 'Polygon' as const, coordinates: [ring] };
}

type UserRow = typeof users.$inferSelect;

/**
 * Cuentas demo: verificadas, con una contraseña aleatoria que nadie conoce (no se puede entrar con
 * email y contraseña; solo por `POST /v1/demo/enter`).
 */
async function ensureDemoUsers(db: Db, now: Date, termsVersion: string) {
  const out = {} as Record<DemoPersona, UserRow>;
  for (const [key, p] of Object.entries(DEMO_PERSONAS) as Array<
    [DemoPersona, (typeof DEMO_PERSONAS)[DemoPersona]]
  >) {
    let [row] = await db.select().from(users).where(eq(users.email, p.email));
    if (!row) {
      await db
        .insert(users)
        .values({
          email: p.email,
          nombre: p.nombre,
          actividad: p.actividad,
          passwordHash: await hashPassword(randomBytes(32).toString('base64url')),
          emailVerifiedAt: now,
        })
        .onConflictDoNothing({ target: users.email });
      [row] = await db.select().from(users).where(eq(users.email, p.email));
      await db.insert(consents).values({ userId: row!.id, termsVersion, aggregateDataOk: false });
    }
    out[key] = row!;
  }
  return out;
}

/** Busca Buenos Aires y sus partidos por nombre (en prod vienen de seedGeo). */
async function findAreas(db: Db) {
  const [prov] = await db
    .select({ id: adminAreas.id })
    .from(adminAreas)
    .where(
      and(
        eq(adminAreas.countryCode, 'AR'),
        eq(adminAreas.level, 1),
        eq(adminAreas.name, 'Buenos Aires'),
      ),
    );
  if (!prov) throw new Error('Modo demo: falta la provincia de Buenos Aires (seedGeo)');
  const partidos = await db
    .select({ id: adminAreas.id, name: adminAreas.name })
    .from(adminAreas)
    .where(
      and(
        eq(adminAreas.parentId, prov.id),
        inArray(
          adminAreas.name,
          DEMO_CAMPOS.map((c) => c.area2),
        ),
      ),
    );
  return { provId: prov.id, partidoId: new Map(partidos.map((p) => [p.name, p.id])) };
}

/** Lluvias diarias de los últimos 12 meses, vía el mismo service que la carga manual. */
async function seedLluvias(
  db: Db,
  campoId: string,
  userId: string,
  now: Date,
  seed: number,
  pluviometroId: string | null,
) {
  const rng = mulberry32(seed);
  const used = new Set<string>();
  for (let i = 365; i >= 1; i--) {
    const d = new Date(now.getTime() - i * DAY);
    const m = d.getUTCMonth();
    const factor = m >= 9 || m <= 2 ? 1.5 : m >= 5 && m <= 7 ? 0.4 : 1;
    if (rng() > (55 / 365) * factor) continue;
    const mm = Math.min(110, Math.round((2 + rng() ** 2 * 38) * 10) / 10);
    const pluv = pluviometroId && rng() < 0.4 ? pluviometroId : null;
    const fecha = isoDay(d);
    const k = `${pluv}:${fecha}`;
    if (used.has(k)) continue;
    used.add(k);
    await upsertLluvia(db, userId, campoId, randomUUID(), { fecha, mm, pluviometroId: pluv });
  }
}

async function demoCampoIds(db: Db, ownerId: string) {
  const rows = await db
    .select({ id: campos.id, name: campos.name })
    .from(campos)
    .where(and(eq(campos.createdBy, ownerId), isNull(campos.deletedAt)));
  return rows;
}

/**
 * Crea (si faltan) las cuentas y los campos demo. Idempotente: si la responsable demo ya tiene
 * algún campo, no se crea nada más (para volver al estado inicial está `resetDemoData`).
 */
export async function ensureDemoData(
  db: Db,
  opts: { now: Date; termsVersion: string },
): Promise<Record<DemoPersona, UserRow>> {
  const { now } = opts;
  const u = await ensureDemoUsers(db, now, opts.termsVersion);
  if ((await demoCampoIds(db, u.responsable.id)).length > 0) return u;

  const { provId, partidoId } = await findAreas(db);
  const camp = campanaDe(now, 7);
  const startYear = Number.parseInt(camp.slice(0, 4), 10);
  const lab = (y: number) => `${y}/${String((y + 1) % 100).padStart(2, '0')}`;
  const ids = {} as Record<(typeof DEMO_CAMPOS)[number]['key'], string>;

  for (const [idx, cfg] of DEMO_CAMPOS.entries()) {
    const input: CreateCampoInput = {
      name: cfg.name,
      countryCode: 'AR',
      area1Id: provId,
      area2Id: partidoId.get(cfg.area2),
      localidad: cfg.localidad,
      location: { lat: cfg.lat, lng: cfg.lng },
      superficieHa: cfg.superficieHa,
      comoLlegar: `Datos de demostración. Desde ${cfg.localidad}, camino rural 8 km.`,
      contacto: { nombre: u.responsable.nombre, telefono: '+54 9 11 0000-0000' },
      contactoVisibilidad: idx === 0 ? 'cuentas' : 'miembros',
      datosPublicos: idx === 0 ? 'basicos' : idx === 1 ? 'lluvias' : 'nada',
      showResponsableName: true,
      hidden: false,
      modoLotes: cfg.modoLotes,
    };
    const campo = await createCampo(db, u.responsable, input, mulberry32(idx + 101));
    ids[cfg.key] = campo.id;

    let loteNorte: string | null = null;
    if (cfg.modoLotes) {
      const l1 = await createLote(db, campo.id, {
        name: 'Lote Norte',
        geom: rect(cfg.lat, cfg.lng, 0.006, 0.006),
        tipoSuelo: 'Argiudol típico',
        aptitud: 'agricola',
      });
      const l2 = await createLote(db, campo.id, {
        name: 'Lote Sur',
        geom: rect(cfg.lat - 0.007, cfg.lng, 0.006, 0.006),
        tipoSuelo: 'Hapludol típico',
        aptitud: 'mixto',
      });
      loteNorte = l1.id;
      for (const [l, cultivos] of [
        [l1, ['Soja', 'Maíz', 'Trigo']],
        [l2, ['Maíz', 'Soja', 'Cebada']],
      ] as const) {
        for (const [k, cultivo] of cultivos.entries()) {
          await createCultivo(db, l.id, { campana: lab(startYear - 2 + k), cultivo });
        }
      }
    } else {
      const [def] = await db
        .select({ id: lotes.id })
        .from(lotes)
        .where(and(eq(lotes.campoId, campo.id), eq(lotes.isDefault, true)));
      loteNorte = def?.id ?? null;
      for (const [k, cultivo] of ['Trigo', 'Soja', 'Maíz'].entries()) {
        if (def) await createCultivo(db, def.id, { campana: lab(startYear - 2 + k), cultivo });
      }
    }

    if (cfg.key !== 'cerrado') {
      const pluv =
        cfg.key === 'grande'
          ? (await createPluviometro(db, campo.id, { name: 'Pluviómetro del casco' })).id
          : null;
      await seedLluvias(db, campo.id, u.responsable.id, now, 500 + idx, pluv);
    }

    if (cfg.key === 'grande' && loteNorte) {
      await db.insert(analisisSuelo).values({
        campoId: campo.id,
        loteId: loteNorte,
        fecha: isoDay(new Date(now.getTime() - 60 * DAY)),
        profundidadDesdeCm: 0,
        profundidadHastaCm: 20,
        laboratorio: 'Laboratorio Demo',
        ph: 6.2,
        moPct: 3.3,
        pPpm: 16,
        nNitratosPpm: 24,
        otros: {},
        createdBy: u.responsable.id,
      });
      await db.insert(novedades).values({
        campoId: campo.id,
        authorId: u.responsable.id,
        loteId: loteNorte,
        fecha: isoDay(new Date(now.getTime() - 5 * DAY)),
        texto: 'Se ve bien la soja en el Lote Norte. Algo de chinche en la cabecera (dato demo).',
        fotoKeys: [],
      });
    }
  }

  // Muestreador: lector en La Demo Grande (vence en 3 días y medio: dispara el aviso),
  // solicitud pendiente en El Ensayo y nada en Campo Cerrado.
  await db.insert(campoMembers).values({
    campoId: ids.grande,
    userId: u.muestreador.id,
    role: 'lector',
    expiresAt: new Date(now.getTime() + 3.5 * DAY),
    grantedBy: u.responsable.id,
  });
  // Y lector sin vencimiento en La Demo Chica (cerca de la anterior) para armar un recorrido.
  await db.insert(campoMembers).values({
    campoId: ids.chica,
    userId: u.muestreador.id,
    role: 'lector',
    expiresAt: null,
    grantedBy: u.responsable.id,
  });
  await db.insert(accessRequests).values({
    campoId: ids.ensayo,
    userId: u.muestreador.id,
    message: 'Hola Laura, hago muestreos de suelo en la zona. ¿Me das acceso? (demo)',
    status: 'pending',
  });
  return u;
}

/** Borra los campos demo (con todo lo que cuelga de ellos) y las notificaciones demo, y re-siembra. */
export async function resetDemoData(db: Db, opts: { now: Date; termsVersion: string }) {
  const u = await ensureDemoUsers(db, opts.now, opts.termsVersion);
  const demoIds = [u.responsable.id, u.muestreador.id];
  await db.transaction(async (tx) => {
    await tx.delete(campos).where(inArray(campos.createdBy, demoIds));
    await tx.delete(accessRequests).where(inArray(accessRequests.userId, demoIds));
    await tx.delete(campoMembers).where(inArray(campoMembers.userId, demoIds));
    await tx.delete(notifications).where(inArray(notifications.userId, demoIds));
  });
  return ensureDemoData(db, opts);
}

/** Campos demo actuales (para la pantalla /demo). */
export async function listDemoCampos(db: Db) {
  const [owner] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, DEMO_PERSONAS.responsable.email));
  if (!owner) return [];
  return demoCampoIds(db, owner.id);
}
