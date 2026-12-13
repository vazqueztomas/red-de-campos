/** Suelo de referencia de la zona del campo (cartografía pública, no análisis del campo). */

export interface SueloReferenciaFuente {
  nombre: string;
  escala: string;
  licencia: string;
  url: string;
}

export interface SueloReferenciaComponente {
  serie: string;
  porcentaje: number;
  fase: string | null;
  posicion: string | null;
  taxonomia: string | null;
}

export interface SueloReferenciaUnidad {
  simbolo: string;
  nombre: string | null;
  tipo: string | null;
  capacidadUso: string | null;
  paisaje: string | null;
  componentes: SueloReferenciaComponente[];
  /** Porcentaje de la zona que ocupa la unidad (solo en el resumen de zona). */
  porcentajeZona: number | null;
}

export interface SueloReferencia {
  fuente: SueloReferenciaFuente;
  /** `campo`: la unidad en la ubicación real (con acceso). `zona`: unidades a 3 km del punto público. */
  alcance: 'campo' | 'zona';
  /** false si la fuente no cubre la ubicación (hoy solo provincia de Buenos Aires). */
  disponible: boolean;
  unidades: SueloReferenciaUnidad[];
}

const CLASES: Record<string, string> = {
  I: 'Sin limitaciones importantes para cultivos',
  II: 'Limitaciones ligeras para cultivos',
  III: 'Limitaciones moderadas para cultivos',
  IV: 'Limitaciones severas para cultivos',
  V: 'Sin aptitud agrícola; apto para pasturas (limitaciones no corregibles)',
  VI: 'Apto para pasturas y ganadería, no para cultivos',
  VII: 'Limitaciones muy severas; uso ganadero extensivo o forestal',
  VIII: 'Sin aptitud agropecuaria',
};

const SUBCLASES: Record<string, string> = {
  e: 'erosión',
  w: 'exceso de agua',
  s: 'limitaciones del suelo',
  c: 'clima',
};

/**
 * Explica una clase de capacidad de uso del USDA adaptada por INTA: `IIIe` → clase III por erosión.
 * Devuelve null si el código no se reconoce.
 */
export function describirCapacidadUso(codigo: string | null): string | null {
  if (!codigo) return null;
  const m = /^(VIII|VII|VI|IV|V|III|II|I)\s*-?\s*([a-z]*)/i.exec(codigo.trim());
  if (!m) return null;
  const clase = CLASES[m[1].toUpperCase()];
  const subs = [...m[2].toLowerCase()].map((c) => SUBCLASES[c]).filter(Boolean);
  return subs.length ? `${clase} (por ${subs.join(' y ')})` : clase;
}
