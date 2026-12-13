import { z } from 'zod';

export const CreateCampoInput = z.object({
  name: z.string().trim().min(2).max(120),
  countryCode: z.string().length(2).toUpperCase(),
  area1Id: z.string().uuid(),
  area2Id: z.string().uuid().optional(),
  localidad: z.string().trim().min(1).max(120),
  location: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  superficieHa: z.number().positive().max(1_000_000),
  comoLlegar: z.string().trim().max(2000).optional(),
  contacto: z
    .object({
      nombre: z.string().trim().max(120).optional(),
      telefono: z.string().trim().max(40).optional(),
    })
    .optional(),
  showResponsableName: z.boolean().default(false),
  hidden: z.boolean().default(false),
  modoLotes: z.boolean().default(false),
});
export type CreateCampoInput = z.infer<typeof CreateCampoInput>;
export type CreateCampoInputRaw = z.input<typeof CreateCampoInput>;

export type SuperficieRango = '<100' | '100–500' | '500–1000' | '1000–5000' | '>5000';

/** La superficie exacta nunca es pública: solo el rango. */
export function superficieRango(ha: number): SuperficieRango {
  if (ha < 100) return '<100';
  if (ha < 500) return '100–500';
  if (ha < 1000) return '500–1000';
  if (ha <= 5000) return '1000–5000';
  return '>5000';
}

export interface LatLng {
  lat: number;
  lng: number;
}

export interface AreaRef {
  id: string;
  name: string;
}

/** Ficha pública: lo único que ve alguien sin acceso. */
export interface PublicCampo {
  id: string;
  name: string;
  localidad: string;
  countryCode: string;
  area1: AreaRef | null;
  area2: AreaRef | null;
  /** `location_public` (desplazada 1-3 km): nunca la ubicación real. */
  ubicacionAprox: LatLng;
  superficieRango: SuperficieRango;
  /** Solo si el responsable lo permite (`show_responsable_name`). */
  responsableNombre?: string;
  /** Solo en la búsqueda: distancia redondeada a 5 km. */
  distanciaKmAprox?: number;
}

/** Ficha completa: solo con acceso vigente. */
export interface FullCampo {
  id: string;
  name: string;
  localidad: string;
  countryCode: string;
  area1: AreaRef | null;
  area2: AreaRef | null;
  location: LatLng;
  ubicacionAprox: LatLng;
  superficieHa: number;
  superficieRango: SuperficieRango;
  fotoKey: string | null;
  comoLlegar: string | null;
  contactoNombre: string | null;
  contactoTelefono: string | null;
  showResponsableName: boolean;
  hidden: boolean;
  modoLotes: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export const CheckDuplicatesInput = z.object({
  name: z.string().trim().min(2).max(120),
  location: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
});
export type CheckDuplicatesInput = z.infer<typeof CheckDuplicatesInput>;

/** Edición parcial (solo el responsable). El país no se cambia. */
export const UpdateCampoInput = z
  .object({
    name: z.string().trim().min(2).max(120),
    area1Id: z.string().uuid(),
    area2Id: z.string().uuid().nullable(),
    localidad: z.string().trim().min(1).max(120),
    location: z.object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    }),
    superficieHa: z.number().positive().max(1_000_000),
    comoLlegar: z.string().trim().max(2000).nullable(),
    contacto: z
      .object({
        nombre: z.string().trim().max(120).nullable().optional(),
        telefono: z.string().trim().max(40).nullable().optional(),
      })
      .optional(),
    showResponsableName: z.boolean(),
    hidden: z.boolean(),
    modoLotes: z.boolean(),
  })
  .partial()
  .strict();
export type UpdateCampoInput = z.infer<typeof UpdateCampoInput>;

export type CampoAccess = 'none' | 'pending' | 'responsable' | 'editor' | 'lector';
