import {
  type ContactoVisibilidad,
  type DatosPublicos,
  type FullCampo,
  type LatLng,
  type PublicCampo,
  superficieRango,
} from '@campos/shared/campos';
import type { GeoPoint } from '../../db/types/geography';
import type { CampoRow } from './queries';

export type { CampoRow } from './queries';

const toLatLng = (p: GeoPoint): LatLng => ({ lat: p.coordinates[1], lng: p.coordinates[0] });

function areas(row: CampoRow) {
  return {
    area1: row.area1Id ? { id: row.area1Id, name: row.area1Name ?? '' } : null,
    area2: row.area2Id ? { id: row.area2Id, name: row.area2Name ?? '' } : null,
  };
}

/**
 * Ficha PÚBLICA. Se arma campo por campo (lista blanca): nunca expone `location`, la superficie
 * exacta, `comoLlegar`, contactos ni lotes.
 */
export function toPublicCampo(
  row: CampoRow,
  opts: { distanciaKmAprox?: number } = {},
): PublicCampo {
  const pub: PublicCampo = {
    id: row.id,
    name: row.name,
    localidad: row.localidad,
    countryCode: row.countryCode,
    ...areas(row),
    ubicacionAprox: toLatLng(row.locationPublic),
    superficieRango: superficieRango(row.superficieHa),
  };
  if (row.showResponsableName && row.responsableNombre)
    pub.responsableNombre = row.responsableNombre;
  if (opts.distanciaKmAprox !== undefined) pub.distanciaKmAprox = opts.distanciaKmAprox;
  return pub;
}

export type MiembroRol = 'responsable' | 'editor' | 'lector';

/** ¿Quien tiene este rol (o ninguno) puede ver el contacto del campo? */
export function puedeVerContacto(visibilidad: string, role: MiembroRol | null): boolean {
  if (role === 'responsable') return true;
  const v = visibilidad as ContactoVisibilidad;
  if (role) return v === 'miembros' || v === 'cuentas';
  return v === 'cuentas';
}

/**
 * Ficha COMPLETA: solo después de `authorize(..., 'campo.read_full')`. El rol de quien mira
 * decide si ve el contacto (el responsable puede reservarlo para sí: `nadie`).
 */
export function toFullCampo(row: CampoRow, role: MiembroRol): FullCampo {
  const contacto = puedeVerContacto(row.contactoVisibilidad, role);
  return {
    id: row.id,
    name: row.name,
    localidad: row.localidad,
    countryCode: row.countryCode,
    ...areas(row),
    location: toLatLng(row.location),
    ubicacionAprox: toLatLng(row.locationPublic),
    superficieHa: row.superficieHa,
    superficieRango: superficieRango(row.superficieHa),
    fotoKey: row.fotoKey,
    comoLlegar: row.comoLlegar,
    contactoNombre: contacto ? row.contactoNombre : null,
    contactoTelefono: contacto ? row.contactoTelefono : null,
    contactoVisibilidad: row.contactoVisibilidad as ContactoVisibilidad,
    datosPublicos: row.datosPublicos as DatosPublicos,
    showResponsableName: row.showResponsableName,
    hidden: row.hidden,
    modoLotes: row.modoLotes,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
