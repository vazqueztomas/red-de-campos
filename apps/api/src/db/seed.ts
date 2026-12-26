import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { campanaDe } from '@campos/shared/campana';
import type { CreateCampoInput } from '@campos/shared/campos';
import { and, eq, inArray } from 'drizzle-orm';
import { loadDotEnv } from '../env';
import { hashPassword } from '../modules/auth/password';
import { createCampo } from '../modules/campos/service';
import { createPluviometro, upsertLluvia } from '../modules/lluvias/service';
import { createCultivo, createLote } from '../modules/lotes/service';
import { createDb, type Db } from './client';
import {
  accessRequests,
  adminAreas,
  analisisSuelo,
  campoMembers,
  campos,
  consents,
  labores,
  lotes,
  stockInsumos,
  stockMovimientos,
  users,
  visitas,
} from './schema';
import { seedGeo } from './seed-geo';

/**
 * Credenciales de desarrollo. DEBEN coincidir con `apps/web/e2e/seed-users.ts`.
 * Usuarios ficticios, ya verificados: el seed no envía ningún email.
 */
export const SEED_PASSWORD = 'campos-dev-2026';
export const SEED_USERS = {
  responsable: {
    email: 'responsable@campos.test',
    nombre: 'Rosa Responsable',
    actividad: 'productor',
    isAdmin: false,
  },
  muestreador: {
    email: 'muestreador@campos.test',
    nombre: 'Mateo Muestreador',
    actividad: 'muestreador',
    isAdmin: false,
  },
  admin: {
    email: 'admin@campos.test',
    nombre: 'Ana Admin',
    actividad: 'otro',
    isAdmin: true,
  },
} as const;

const DAY = 86_400_000;
const TERMS_VERSION = process.env.TERMS_VERSION ?? '2026-12';

interface SeedCampo {
  name: string;
  area2: string; // nombre del partido (provincia de Buenos Aires)
  localidad: string;
  lat: number;
  lng: number;
  superficieHa: number;
  modoLotes: boolean;
  /** Lluvia anual aproximada (mm) para generar datos verosímiles. */
  mmAnuales: number;
}

const CAMPOS: SeedCampo[] = [
  {
    name: 'La Esperanza',
    area2: 'Pergamino',
    localidad: 'Pergamino',
    lat: -33.89,
    lng: -60.57,
    superficieHa: 320,
    modoLotes: true,
    mmAnuales: 980,
  },
  {
    name: 'El Ombú',
    area2: 'Pergamino',
    localidad: 'Manuel Ocampo',
    lat: -33.97,
    lng: -60.34,
    superficieHa: 180,
    modoLotes: false,
    mmAnuales: 950,
  },
  {
    name: 'Los Tres Ceibos',
    area2: 'Junín',
    localidad: 'Junín',
    lat: -34.59,
    lng: -60.95,
    superficieHa: 540,
    modoLotes: true,
    mmAnuales: 900,
  },
  {
    name: 'San Cayetano',
    area2: 'Junín',
    localidad: 'Agustín Roca',
    lat: -34.62,
    lng: -61.1,
    superficieHa: 95,
    modoLotes: false,
    mmAnuales: 880,
  },
  {
    name: 'Cerro Chico',
    area2: 'Tandil',
    localidad: 'Tandil',
    lat: -37.32,
    lng: -59.13,
    superficieHa: 410,
    modoLotes: false,
    mmAnuales: 840,
  },
];

/** PRNG determinístico (mulberry32): el seed produce siempre los mismos datos. */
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

/** UUID determinístico a partir de una clave (los ids de lluvia los genera el cliente). */
function detUuid(key: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  const s =
    hex(h1) + hex(h2) + hex(Math.imul(h1 ^ h2, 2246822507)) + hex(Math.imul(h2, 3266489909));
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-4${s.slice(13, 16)}-a${s.slice(17, 20)}-${s.slice(20, 32)}`;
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

async function ensureUsers(db: Db, now: Date) {
  const passwordHash = await hashPassword(SEED_PASSWORD);
  const out: Record<keyof typeof SEED_USERS, typeof users.$inferSelect> = {} as never;
  for (const [key, u] of Object.entries(SEED_USERS) as Array<
    [keyof typeof SEED_USERS, (typeof SEED_USERS)[keyof typeof SEED_USERS]]
  >) {
    await db
      .insert(users)
      .values({ ...u, passwordHash, emailVerifiedAt: now })
      .onConflictDoNothing({ target: users.email });
    const [row] = await db.select().from(users).where(eq(users.email, u.email));
    out[key] = row!;
    const [c] = await db
      .select({ id: consents.id })
      .from(consents)
      .where(eq(consents.userId, row!.id));
    if (!c) {
      await db
        .insert(consents)
        .values({ userId: row!.id, termsVersion: TERMS_VERSION, aggregateDataOk: true });
    }
  }
  return out;
}

/** Lluvias diarias de los últimos 2 años, vía el mismo service que PUT /campos/:id/lluvias/:id. */
async function seedLluvias(
  db: Db,
  campo: { id: string },
  userId: string,
  now: Date,
  cfg: SeedCampo,
  idx: number,
  pluviometroId: string | null,
) {
  const rng = mulberry32(1000 + idx);
  // ~ mmAnuales repartidos en ~55 días de lluvia por año (media ≈ 18 mm)
  const probDia = 55 / 365;
  const dias = 2 * 365;
  for (let i = dias; i >= 1; i--) {
    const d = new Date(now.getTime() - i * DAY);
    // estacionalidad simple: más lluvia en primavera-verano (hemisferio sur)
    const m = d.getUTCMonth();
    const factor = m >= 9 || m <= 2 ? 1.5 : m >= 5 && m <= 7 ? 0.4 : 1;
    if (rng() > probDia * factor) continue;
    const mm = Math.min(120, Math.round((2 + rng() ** 2 * 2.2 * (cfg.mmAnuales / 55)) * 10) / 10);
    const fecha = isoDay(d);
    const pluv = pluviometroId && rng() < 0.5 ? pluviometroId : null;
    await upsertLluvia(db, userId, campo.id, detUuid(`${campo.id}:${pluv ?? 'campo'}:${fecha}`), {
      fecha,
      mm,
      pluviometroId: pluv,
    });
  }
}

export interface SeedResult {
  users: number;
  campos: number;
}

/**
 * Datos de desarrollo. Idempotente: usuarios por email, campos por (nombre, creador); los datos
 * hijos (lotes, lluvias, cultivos, análisis) solo se crean junto con un campo nuevo.
 * `now` se inyecta para poder testear con fechas fijas.
 */
export async function runSeed(db: Db, opts: { now?: Date } = {}): Promise<SeedResult> {
  const now = opts.now ?? new Date();
  await seedGeo(db);
  const u = await ensureUsers(db, now);

  const [prov] = await db
    .select({ id: adminAreas.id })
    .from(adminAreas)
    .where(
      and(eq(adminAreas.countryCode, 'AR'), eq(adminAreas.level, 1), eq(adminAreas.code, '06')),
    );
  if (!prov) throw new Error('Falta la provincia de Buenos Aires (seedGeo)');
  const partidos = await db
    .select({ id: adminAreas.id, name: adminAreas.name })
    .from(adminAreas)
    .where(
      and(
        eq(adminAreas.parentId, prov.id),
        inArray(
          adminAreas.name,
          CAMPOS.map((c) => c.area2),
        ),
      ),
    );
  const partidoId = new Map(partidos.map((p) => [p.name, p.id]));

  const camp = campanaDe(now, 7);
  const startYear = Number.parseInt(camp.slice(0, 4), 10);
  const lab = (y: number) => `${y}/${String((y + 1) % 100).padStart(2, '0')}`;
  const created: Array<{ id: string; cfg: SeedCampo }> = [];
  const all: Array<{ id: string; cfg: SeedCampo }> = [];

  for (const [idx, cfg] of CAMPOS.entries()) {
    const [existing] = await db
      .select({ id: campos.id })
      .from(campos)
      .where(and(eq(campos.name, cfg.name), eq(campos.createdBy, u.responsable.id)));
    if (existing) {
      all.push({ id: existing.id, cfg });
      continue;
    }

    const area2Id = partidoId.get(cfg.area2);
    if (!area2Id) throw new Error(`Partido no encontrado: ${cfg.area2}`);
    const input: CreateCampoInput = {
      name: cfg.name,
      countryCode: 'AR',
      area1Id: prov.id,
      area2Id,
      localidad: cfg.localidad,
      location: { lat: cfg.lat, lng: cfg.lng },
      superficieHa: cfg.superficieHa,
      comoLlegar: `Desde ${cfg.localidad}, camino rural, 12 km (dato de prueba).`,
      contacto: { nombre: u.responsable.nombre, telefono: '+54 9 11 5555-0000' },
      // El primero comparte el contacto con cualquier cuenta (para probar los botones).
      contactoVisibilidad: idx === 0 ? 'cuentas' : 'miembros',
      datosPublicos: idx === 0 ? 'basicos' : idx === 1 ? 'lluvias' : 'nada',
      showResponsableName: idx % 2 === 0,
      hidden: false,
      modoLotes: cfg.modoLotes,
    };
    // rng fijo: la ubicación pública queda igual en cada reset
    const campo = await createCampo(db, u.responsable, input, mulberry32(idx + 7));
    created.push({ id: campo.id, cfg });
    all.push({ id: campo.id, cfg });

    // Lotes y cultivos
    if (cfg.modoLotes) {
      const l1 = await createLote(db, campo.id, {
        name: 'Lote Norte',
        codigo: '1',
        geom: rect(cfg.lat, cfg.lng, 0.006, 0.006),
        tipoSuelo: 'Argiudol típico',
        aptitud: 'agricola',
      });
      const l2 = await createLote(db, campo.id, {
        name: 'Lote Sur',
        codigo: '2',
        geom: rect(cfg.lat - 0.007, cfg.lng, 0.006, 0.006),
        tipoSuelo: 'Hapludol típico',
        aptitud: 'mixto',
      });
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
      for (const [k, cultivo] of ['Trigo', 'Soja', 'Maíz'].entries()) {
        await createCultivo(db, def!.id, { campana: lab(startYear - 2 + k), cultivo });
      }
    }

    // Lluvias de 2 años (el primer campo tiene además un pluviómetro con nombre)
    const pluv =
      idx === 0
        ? (await createPluviometro(db, campo.id, { name: 'Pluviómetro del casco' })).id
        : null;
    await seedLluvias(db, campo, u.responsable.id, now, cfg, idx, pluv);
  }

  // Análisis de suelo (módulo suelo aún no en main: inserción directa). Solo con el primer campo nuevo.
  const first = created.find((c) => c.cfg.name === CAMPOS[0]!.name);
  if (first) {
    const [lote] = await db
      .select({ id: lotes.id })
      .from(lotes)
      .where(and(eq(lotes.campoId, first.id), eq(lotes.name, 'Lote Norte')));
    await db.insert(analisisSuelo).values([
      {
        campoId: first.id,
        loteId: lote!.id,
        fecha: isoDay(new Date(now.getTime() - 400 * DAY)),
        profundidadDesdeCm: 0,
        profundidadHastaCm: 20,
        laboratorio: 'Laboratorio Pampa',
        ph: 6.1,
        moPct: 3.2,
        pPpm: 14.5,
        nNitratosPpm: 21,
        otros: { s_sulfatos: { valor: 9, unidad: 'ppm' } },
        createdBy: u.responsable.id,
      },
      {
        campoId: first.id,
        loteId: lote!.id,
        fecha: isoDay(new Date(now.getTime() - 40 * DAY)),
        profundidadDesdeCm: 0,
        profundidadHastaCm: 20,
        laboratorio: 'Laboratorio Pampa',
        ph: 6.3,
        moPct: 3.4,
        pPpm: 18,
        nNitratosPpm: 26.5,
        otros: { zn_zinc: { valor: 1.1, unidad: 'ppm' } },
        createdBy: u.responsable.id,
      },
    ]);
  }

  // Accesos del muestreador: una solicitud pendiente y un acceso que vence en 3 días.
  const byName = new Map(all.map((c) => [c.cfg.name, c.id]));
  const pendiente = byName.get('Los Tres Ceibos');
  const venciendo = byName.get('El Ombú');
  if (pendiente) {
    await db
      .insert(accessRequests)
      .values({
        campoId: pendiente,
        userId: u.muestreador.id,
        message: 'Hola, hago muestreos de suelo en la zona. ¿Puedo ver el campo?',
        status: 'pending',
      })
      .onConflictDoNothing();
  }
  if (venciendo) {
    await db
      .insert(campoMembers)
      .values({
        campoId: venciendo,
        userId: u.muestreador.id,
        role: 'lector',
        // la ventana del job de aviso es [now+3d, now+4d): quedamos adentro con margen
        expiresAt: new Date(now.getTime() + 3.5 * DAY),
        grantedBy: u.responsable.id,
      })
      .onConflictDoNothing();
  }

  // Segundo campo cerca de El Ombú (unos 25 km, mismo partido) con acceso sin vencimiento, para
  // probar el planificador de recorridos con dos paradas.
  const cercano = byName.get('La Esperanza');
  if (cercano) {
    await db
      .insert(campoMembers)
      .values({
        campoId: cercano,
        userId: u.muestreador.id,
        role: 'lector',
        expiresAt: null,
        grantedBy: u.responsable.id,
      })
      .onConflictDoNothing();
  }

  // Bitácora: dos visitas del muestreador a El Ombú (ids fijos: el seed es idempotente).
  if (venciendo) {
    const ombu = CAMPOS.find((c) => c.name === 'El Ombú');
    const hace = (h: number) => new Date(now.getTime() - h * 3_600_000);
    await db
      .insert(visitas)
      .values([
        {
          id: '00000000-0000-4000-8000-0000000000a1',
          campoId: venciendo,
          authorId: u.muestreador.id,
          visitadaAt: hace(5),
          nota: 'Humedad buena a 20 cm. Tomé 12 submuestras para el análisis.',
          ubicacion: ombu ? { type: 'Point', coordinates: [ombu.lng, ombu.lat] } : null,
          precisionM: 8,
        },
        {
          id: '00000000-0000-4000-8000-0000000000a2',
          campoId: venciendo,
          authorId: u.muestreador.id,
          visitadaAt: hace(30),
          nota: 'Rastrojo parejo, sin encharcamientos en las cabeceras.',
          ubicacion: null,
        },
      ])
      .onConflictDoNothing();
  }

  // Calendario de labores: una siembra hecha, una aplicación para mañana y una cosecha planificada.
  if (venciendo) {
    const [lote] = await db
      .select({ id: lotes.id })
      .from(lotes)
      .where(eq(lotes.campoId, venciendo))
      .orderBy(lotes.createdAt)
      .limit(1);
    if (lote) {
      const dia = (n: number) =>
        new Date(now.getTime() + n * 86_400_000).toISOString().slice(0, 10);
      const fila = (
        n: string,
        d: number,
        tipo: string,
        estado: string,
        cultivo: string | null,
        detalle: Record<string, string | number>,
        nota = '',
      ) => ({
        id: `00000000-0000-4000-8000-0000000000b${n}`,
        campoId: venciendo,
        loteId: lote.id,
        campana: campanaDe(dia(d), 7),
        tipo,
        estado,
        fecha: dia(d),
        cultivo,
        nota,
        detalle,
        createdBy: u.responsable.id,
      });
      await db
        .insert(labores)
        .values([
          fila('1', -60, 'siembra', 'hecha', 'Soja', { variedad: 'DM 46i', densidad: 320000 }),
          fila('2', 1, 'aplicacion', 'planificada', 'Soja', {
            producto: 'Glifosato',
            dosis: 2,
            unidad: 'l/ha',
            objetivo: 'Barbecho de malezas',
          }),
          fila('3', 120, 'cosecha', 'planificada', 'Soja', {}, 'Si el cultivo llega en fecha'),
        ])
        .onConflictDoNothing();
    }
  }

  // Stock de insumos de El Ombú: gasoil (saldo bajo, para ver el aviso), semilla y herbicida.
  if (venciendo) {
    const ins = (n: string, nombre: string, categoria: string, unidad: string, minimo: number) => ({
      id: `00000000-0000-4000-8000-0000000000c${n}`,
      campoId: venciendo,
      nombre,
      categoria,
      unidad,
      minimo: String(minimo),
      createdBy: u.responsable.id,
    });
    await db
      .insert(stockInsumos)
      .values([
        ins('1', 'Gasoil', 'gasoil', 'l', 300),
        ins('2', 'Semilla de soja DM 46i', 'semillas', 'bolsas', 5),
        ins('3', 'Glifosato', 'quimicos', 'l', 20),
      ])
      .onConflictDoNothing();
    const dia = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString().slice(0, 10);
    const mov = (
      n: string,
      i: string,
      tipo: string,
      cantidad: number,
      d: number,
      nota: string,
    ) => ({
      id: `00000000-0000-4000-8000-0000000000d${n}`,
      campoId: venciendo,
      insumoId: `00000000-0000-4000-8000-0000000000c${i}`,
      tipo,
      cantidad: String(cantidad),
      fecha: dia(d),
      nota,
      createdBy: u.responsable.id,
    });
    await db
      .insert(stockMovimientos)
      .values([
        mov('1', '1', 'entrada', 1000, -70, 'Compra a la cooperativa'),
        mov('2', '1', 'salida', 750, -45, 'Siembra'),
        mov('3', '2', 'entrada', 40, -65, ''),
        mov('4', '2', 'salida', 32, -60, 'Siembra lote 1'),
        mov('5', '3', 'entrada', 100, -30, ''),
        mov('6', '3', 'salida', 40, -10, 'Barbecho'),
      ])
      .onConflictDoNothing();
  }

  return { users: Object.keys(u).length, campos: all.length };
}

// `pnpm db:seed`
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  loadDotEnv();
  if (process.env.NODE_ENV === 'production') {
    console.error('db:seed no corre con NODE_ENV=production');
    process.exit(1);
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Falta DATABASE_URL');
  const { db, pool } = createDb(url);
  try {
    const r = await runSeed(db);
    console.log(`Seed listo: ${r.users} usuarios, ${r.campos} campos`);
  } finally {
    await pool.end();
  }
}
