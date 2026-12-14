import type {
  ContactoVisibilidad,
  CreateCampoInput,
  DatosPublicos,
  FullCampo,
  LatLng,
  UpdateCampoInput,
} from '@campos/shared/campos';

/** Estado del formulario (los campos de texto viven como string). */
export interface CampoFormState {
  name: string;
  countryCode: string;
  area1Id: string;
  area2Id: string;
  localidad: string;
  superficieHa: string;
  comoLlegar: string;
  contactoNombre: string;
  contactoTelefono: string;
  contactoVisibilidad: ContactoVisibilidad;
  datosPublicos: DatosPublicos;
  showResponsableName: boolean;
  hidden: boolean;
  modoLotes: boolean;
  location: LatLng | null;
}

export const EMPTY_FORM: CampoFormState = {
  name: '',
  countryCode: 'AR',
  area1Id: '',
  area2Id: '',
  localidad: '',
  superficieHa: '',
  comoLlegar: '',
  contactoNombre: '',
  contactoTelefono: '',
  contactoVisibilidad: 'miembros',
  datosPublicos: 'nada',
  showResponsableName: false,
  hidden: false,
  modoLotes: false,
  location: null,
};

/** Claves de `campo.crear.errores.*`. */
export type FormErrorKey =
  'nombre' | 'pais' | 'provincia' | 'localidad' | 'superficie' | 'ubicacion' | 'coordenadas';

export type FormErrors = Partial<Record<keyof CampoFormState, FormErrorKey>>;

/** Acepta "1.200,5", "1200.5" y "1200,5". */
export function parseSuperficie(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const normalized = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const n = Number(normalized);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function isValidLocation(l: LatLng | null): l is LatLng {
  return (
    !!l &&
    Number.isFinite(l.lat) &&
    Number.isFinite(l.lng) &&
    Math.abs(l.lat) <= 90 &&
    Math.abs(l.lng) <= 180
  );
}

export function validateUbicacion(s: CampoFormState): FormErrors {
  if (!s.location) return { location: 'ubicacion' };
  if (!isValidLocation(s.location)) return { location: 'coordenadas' };
  return {};
}

export function validateDatos(s: CampoFormState, opts: { editing?: boolean } = {}): FormErrors {
  const e: FormErrors = {};
  if (s.name.trim().length < 2) e.name = 'nombre';
  if (!opts.editing && !s.countryCode) e.countryCode = 'pais';
  if (!s.area1Id) e.area1Id = 'provincia';
  if (!s.localidad.trim()) e.localidad = 'localidad';
  if (parseSuperficie(s.superficieHa) === null) e.superficieHa = 'superficie';
  return e;
}

const opt = (v: string): string | undefined => v.trim() || undefined;

/** Arma el body de `POST /campos`. Asume el formulario ya validado. */
export function buildCreateInput(s: CampoFormState): CreateCampoInput {
  const nombre = opt(s.contactoNombre);
  const telefono = opt(s.contactoTelefono);
  return {
    name: s.name.trim(),
    countryCode: s.countryCode,
    area1Id: s.area1Id,
    area2Id: s.area2Id || undefined,
    localidad: s.localidad.trim(),
    location: s.location as LatLng,
    superficieHa: parseSuperficie(s.superficieHa) as number,
    comoLlegar: opt(s.comoLlegar),
    contacto: nombre || telefono ? { nombre, telefono } : undefined,
    contactoVisibilidad: s.contactoVisibilidad,
    datosPublicos: s.datosPublicos,
    showResponsableName: s.showResponsableName,
    hidden: s.hidden,
    modoLotes: s.modoLotes,
  };
}

export function formFromCampo(c: FullCampo): CampoFormState {
  return {
    name: c.name,
    countryCode: c.countryCode,
    area1Id: c.area1?.id ?? '',
    area2Id: c.area2?.id ?? '',
    localidad: c.localidad,
    superficieHa: String(c.superficieHa),
    comoLlegar: c.comoLlegar ?? '',
    contactoNombre: c.contactoNombre ?? '',
    contactoTelefono: c.contactoTelefono ?? '',
    contactoVisibilidad: c.contactoVisibilidad ?? 'miembros',
    datosPublicos: c.datosPublicos ?? 'nada',
    showResponsableName: c.showResponsableName,
    hidden: c.hidden,
    modoLotes: c.modoLotes,
    location: { ...c.location },
  };
}

/**
 * Body de `PATCH /campos/:id` con solo lo que cambió (la ubicación sin cambios no se manda:
 * el API regenera la ubicación pública, desplazada, cada vez que la recibe).
 */
export function buildUpdateInput(original: CampoFormState, next: CampoFormState): UpdateCampoInput {
  const patch: UpdateCampoInput = {};
  if (next.name.trim() !== original.name) patch.name = next.name.trim();
  if (next.area1Id !== original.area1Id) patch.area1Id = next.area1Id;
  if (next.area2Id !== original.area2Id) patch.area2Id = next.area2Id || null;
  if (next.localidad.trim() !== original.localidad) patch.localidad = next.localidad.trim();
  const sup = parseSuperficie(next.superficieHa);
  if (sup !== null && sup !== parseSuperficie(original.superficieHa)) patch.superficieHa = sup;
  if (next.comoLlegar.trim() !== original.comoLlegar.trim()) {
    patch.comoLlegar = opt(next.comoLlegar) ?? null;
  }
  const contacto: NonNullable<UpdateCampoInput['contacto']> = {};
  if (next.contactoNombre.trim() !== original.contactoNombre.trim()) {
    contacto.nombre = opt(next.contactoNombre) ?? null;
  }
  if (next.contactoTelefono.trim() !== original.contactoTelefono.trim()) {
    contacto.telefono = opt(next.contactoTelefono) ?? null;
  }
  if (Object.keys(contacto).length > 0) patch.contacto = contacto;
  if (next.contactoVisibilidad !== original.contactoVisibilidad) {
    patch.contactoVisibilidad = next.contactoVisibilidad;
  }
  if (next.datosPublicos !== original.datosPublicos) patch.datosPublicos = next.datosPublicos;
  if (next.showResponsableName !== original.showResponsableName) {
    patch.showResponsableName = next.showResponsableName;
  }
  if (next.hidden !== original.hidden) patch.hidden = next.hidden;
  if (next.modoLotes !== original.modoLotes) patch.modoLotes = next.modoLotes;
  const a = original.location;
  const b = next.location;
  if (b && (!a || a.lat !== b.lat || a.lng !== b.lng)) patch.location = b;
  return patch;
}
