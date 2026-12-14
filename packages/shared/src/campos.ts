import { z } from 'zod';

/**
 * Quién ve el contacto del campo (nombre y teléfono). Lo elige el responsable.
 * - `nadie`: solo el responsable.
 * - `miembros` (default): quienes tienen acceso aprobado.
 * - `cuentas`: además, cualquier persona registrada que lo pida desde la ficha pública.
 */
export const ContactoVisibilidad = z.enum(['nadie', 'miembros', 'cuentas']);
export type ContactoVisibilidad = z.infer<typeof ContactoVisibilidad>;

/**
 * Qué muestra el campo a quien todavía no tiene acceso (sin invitación ni solicitud). Lo elige el
 * responsable; por defecto no se muestra nada.
 * - `nada` (default): solo la ficha pública de siempre.
 * - `lluvias`: además, las lluvias (acumulados de la campaña y las últimas cargadas).
 * - `basicos`: lluvias y los cultivos de la campaña actual (solo nombres, sin lotes ni análisis).
 */
export const DatosPublicos = z.enum(['nada', 'lluvias', 'basicos']);
export type DatosPublicos = z.infer<typeof DatosPublicos>;

/** Serie de lluvias de una campaña (12 meses) sin identificar el pluviómetro. */
export interface PublicoLluviasCampana {
  campana: string;
  total: { mmTotal: number; diasConLluvia: number };
  meses: { periodo: string; mmTotal: number; diasConLluvia: number }[];
}

/** Respuesta de `GET /campos/:id/publico` (solo si el responsable eligió compartir algo). */
export interface CampoDatosPublicos {
  nivel: Exclude<DatosPublicos, 'nada'>;
  lluvias: {
    actual: PublicoLluviasCampana;
    anterior: PublicoLluviasCampana;
    ultimas: { fecha: string; mm: number }[];
  };
  /** Solo con `basicos`: cultivos de la campaña actual, sin repetir. */
  cultivos?: string[];
}

/** Respuesta de `GET /campos/:id/contacto`. */
export interface CampoContacto {
  nombre: string | null;
  telefono: string;
}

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
  contactoVisibilidad: ContactoVisibilidad.default('miembros'),
  datosPublicos: DatosPublicos.default('nada'),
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
  /**
   * Solo en `GET /campos/:id`: el responsable eligió mostrar el contacto a cualquier cuenta y
   * hay teléfono. El número no viene acá: se pide con `GET /campos/:id/contacto`.
   */
  contactoDisponible?: boolean;
  /** Solo en `GET /campos/:id`: qué datos más puede pedir con `GET /campos/:id/publico`. */
  datosPublicos?: DatosPublicos;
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
  contactoVisibilidad: ContactoVisibilidad;
  datosPublicos: DatosPublicos;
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
    contactoVisibilidad: ContactoVisibilidad,
    datosPublicos: DatosPublicos,
    showResponsableName: z.boolean(),
    hidden: z.boolean(),
    modoLotes: z.boolean(),
  })
  .partial()
  .strict();
export type UpdateCampoInput = z.infer<typeof UpdateCampoInput>;

export type CampoAccess = 'none' | 'pending' | 'responsable' | 'editor' | 'lector';

/** Prefijo telefónico internacional por país (los que soporta la app). */
const PREFIJO_PAIS: Record<string, string> = { AR: '54', UY: '598', PY: '595' };

/**
 * Número en formato internacional solo con dígitos (lo que piden `wa.me` y `tel:`), o null si
 * no parece un teléfono. Acepta "+54 9 2477 123456", "0054...", o un número local con código
 * de área ("02477 15-123456" no: el "15" local no se puede quitar con seguridad, ver ayuda).
 * Para WhatsApp en Argentina hace falta el 9 de celular después del 54: con `whatsapp` se
 * agrega si falta (para llamar no, porque un fijo no lo lleva).
 */
export function telefonoInternacional(
  raw: string,
  countryCode: string,
  opts: { whatsapp?: boolean } = {},
): string | null {
  const t = raw.trim();
  let digits = t.replace(/\D/g, '');
  if (t.startsWith('+')) {
    // ya es internacional
  } else if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else {
    const pref = PREFIJO_PAIS[countryCode.toUpperCase()];
    if (!pref) return null;
    digits = pref + digits.replace(/^0+/, '');
  }
  if (opts.whatsapp && digits.startsWith('54') && !digits.startsWith('549')) {
    digits = `549${digits.slice(2)}`;
  }
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

/** Links de contacto: WhatsApp con un mensaje que nombra el campo, y llamada. */
export function contactoLinks(
  telefono: string,
  countryCode: string,
  mensaje: string,
): { whatsapp: string; llamar: string } | null {
  const tel = telefonoInternacional(telefono, countryCode);
  const wa = telefonoInternacional(telefono, countryCode, { whatsapp: true });
  if (!tel || !wa) return null;
  return {
    whatsapp: `https://wa.me/${wa}?text=${encodeURIComponent(mensaje)}`,
    llamar: `tel:+${tel}`,
  };
}
