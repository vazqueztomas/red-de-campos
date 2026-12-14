import type { CreateCampoInput, LatLng, UpdateCampoInput } from '@campos/shared/campos';
import { isInsideCountry } from '@campos/shared/country-bbox';
import { and, eq, isNull } from 'drizzle-orm';
import type { Db, DbOrTx } from '../../db/client';
import {
  accessRequests,
  adminAreas,
  campoMembers,
  campos,
  countries,
  lotes,
} from '../../db/schema';
import { AppError } from '../../http/errors';
import { jitter } from './public-location';
import { type CampoRow, getCampoRow } from './queries';

async function validateGeo(
  db: DbOrTx,
  input: Pick<CreateCampoInput, 'countryCode' | 'location' | 'area1Id' | 'area2Id'>,
) {
  const [country] = await db.select().from(countries).where(eq(countries.code, input.countryCode));
  if (!country) throw new AppError('invalid_country', 400, 'País no soportado');

  if (!isInsideCountry(input.countryCode, input.location.lat, input.location.lng)) {
    throw new AppError('location_out_of_country', 400, 'La ubicación está fuera del país elegido');
  }

  const [a1] = await db.select().from(adminAreas).where(eq(adminAreas.id, input.area1Id));
  if (!a1 || a1.countryCode !== input.countryCode || a1.level !== 1) {
    throw new AppError('invalid_area', 400, 'La provincia no corresponde al país');
  }
  if (input.area2Id) {
    const [a2] = await db.select().from(adminAreas).where(eq(adminAreas.id, input.area2Id));
    if (a2?.level !== 2 || a2.parentId !== a1.id) {
      throw new AppError('invalid_area', 400, 'El partido no pertenece a la provincia');
    }
  }
}

const toGeo = (p: LatLng) => ({
  type: 'Point' as const,
  coordinates: [p.lng, p.lat] as [number, number],
});

/**
 * Crea, en una transacción: el campo (con `location_public` desplazada), el lote default
 * "Lote único" con la superficie del campo y el membership `responsable` del creador.
 */
export async function createCampo(
  db: Db,
  user: { id: string; emailVerifiedAt: Date | null },
  input: CreateCampoInput,
  rng: () => number = Math.random,
  opts: { requireVerifiedEmail?: boolean } = {},
): Promise<CampoRow> {
  // Sin email (MAIL_DRIVER=off) no hay forma de verificar: no se exige.
  if ((opts.requireVerifiedEmail ?? true) && !user.emailVerifiedAt) {
    throw new AppError('email_not_verified', 403, 'Verificá tu email para crear un campo');
  }
  await validateGeo(db, input);
  const publicPoint = jitter(input.location, rng);

  const campoId = await db.transaction(async (tx) => {
    const [campo] = await tx
      .insert(campos)
      .values({
        name: input.name,
        countryCode: input.countryCode,
        area1Id: input.area1Id,
        area2Id: input.area2Id ?? null,
        localidad: input.localidad,
        location: toGeo(input.location),
        locationPublic: toGeo(publicPoint),
        superficieHa: input.superficieHa,
        comoLlegar: input.comoLlegar ?? null,
        contactoNombre: input.contacto?.nombre ?? null,
        contactoTelefono: input.contacto?.telefono ?? null,
        contactoVisibilidad: input.contactoVisibilidad,
        datosPublicos: input.datosPublicos,
        showResponsableName: input.showResponsableName,
        hidden: input.hidden,
        modoLotes: input.modoLotes,
        createdBy: user.id,
      })
      .returning({ id: campos.id });
    const id = campo!.id;
    await tx.insert(lotes).values({
      campoId: id,
      name: 'Lote único',
      superficieHa: input.superficieHa,
      isDefault: true,
    });
    await tx
      .insert(campoMembers)
      .values({ campoId: id, userId: user.id, role: 'responsable', grantedBy: user.id });
    return id;
  });

  return (await getCampoRow(db, campoId))!;
}

/** PATCH: si cambia `location` se regenera `location_public` (nuevo jitter). */
export async function updateCampo(
  db: Db,
  campoId: string,
  patch: UpdateCampoInput,
  rng: () => number = Math.random,
): Promise<CampoRow> {
  const current = await getCampoRow(db, campoId);
  if (!current) throw new AppError('not_found', 404, 'Campo no encontrado');
  if (patch.hidden === false) {
    const [mod] = await db
      .select({ at: campos.moderatedHiddenAt })
      .from(campos)
      .where(eq(campos.id, campoId));
    if (mod?.at) {
      throw new AppError(
        'hidden_by_moderation',
        403,
        'Este campo fue ocultado por moderación. Escribinos para revisarlo.',
      );
    }
  }

  const geoChanged =
    patch.location !== undefined || patch.area1Id !== undefined || patch.area2Id !== undefined;
  if (geoChanged) {
    await validateGeo(db, {
      countryCode: current.countryCode,
      location: patch.location ?? {
        lat: current.location.coordinates[1],
        lng: current.location.coordinates[0],
      },
      area1Id: patch.area1Id ?? current.area1Id ?? '',
      area2Id:
        patch.area2Id === undefined ? (current.area2Id ?? undefined) : (patch.area2Id ?? undefined),
    });
  }

  const set: Partial<typeof campos.$inferInsert> = {};
  if (patch.name !== undefined) set.name = patch.name;
  if (patch.localidad !== undefined) set.localidad = patch.localidad;
  if (patch.area1Id !== undefined) set.area1Id = patch.area1Id;
  if (patch.area2Id !== undefined) set.area2Id = patch.area2Id;
  if (patch.superficieHa !== undefined) set.superficieHa = patch.superficieHa;
  if (patch.comoLlegar !== undefined) set.comoLlegar = patch.comoLlegar;
  if (patch.contacto?.nombre !== undefined) set.contactoNombre = patch.contacto.nombre;
  if (patch.contacto?.telefono !== undefined) set.contactoTelefono = patch.contacto.telefono;
  if (patch.contactoVisibilidad !== undefined) set.contactoVisibilidad = patch.contactoVisibilidad;
  if (patch.datosPublicos !== undefined) set.datosPublicos = patch.datosPublicos;
  if (patch.showResponsableName !== undefined) set.showResponsableName = patch.showResponsableName;
  if (patch.hidden !== undefined) set.hidden = patch.hidden;
  if (patch.modoLotes !== undefined) set.modoLotes = patch.modoLotes;
  if (patch.location) {
    set.location = toGeo(patch.location);
    set.locationPublic = toGeo(jitter(patch.location, rng));
  }

  await db
    .update(campos)
    .set(set)
    .where(and(eq(campos.id, campoId), isNull(campos.deletedAt)));
  return (await getCampoRow(db, campoId))!;
}

/** Soft delete; las solicitudes de acceso pendientes pasan a `cancelled`. */
export async function deleteCampo(db: Db, campoId: string, now: Date): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(campos)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(campos.id, campoId), isNull(campos.deletedAt)));
    await tx
      .update(accessRequests)
      .set({ status: 'cancelled', updatedAt: now })
      .where(and(eq(accessRequests.campoId, campoId), eq(accessRequests.status, 'pending')));
  });
}
