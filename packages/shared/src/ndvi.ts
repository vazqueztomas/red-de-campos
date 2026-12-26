import { z } from 'zod';

/** Una medición de índice verde (NDVI) de un lote en un día con imagen satelital útil. */
export const NdviPuntoSchema = z.object({
  /** Día de la imagen (YYYY-MM-DD). */
  fecha: z.string(),
  /** Promedio del NDVI sobre el lote, de -1 a 1 (en cultivos: ~0,1 suelo desnudo a ~0,9 cultivo pleno). */
  ndvi: z.number().min(-1).max(1),
  /** Porcentaje del lote con píxeles limpios (sin nubes ni sombras). */
  validoPct: z.number().min(0).max(100),
});
export type NdviPunto = z.infer<typeof NdviPuntoSchema>;

export const NDVI_FUENTE = {
  nombre: 'Copernicus Sentinel-2 L2A (ESA), vía Earth Search (Element 84)',
  url: 'https://registry.opendata.aws/sentinel-2-l2a-cogs/',
  licencia: 'Datos abiertos de Copernicus: uso libre, incluso comercial, citando la fuente',
  resolucion: '10 m, una imagen cada ~5 días si no hay nubes',
} as const;

/**
 * `ok`: hay serie. `sin_poligono`: el lote no tiene contorno dibujado. `sin_datos`: ya se buscó y
 * no hubo imágenes limpias. `apagado`: el servidor no tiene la fuente habilitada.
 */
export type NdviEstado = 'ok' | 'sin_poligono' | 'sin_datos' | 'apagado';

export interface NdviOut {
  estado: NdviEstado;
  serie: NdviPunto[];
  /** true si se está buscando imágenes nuevas: conviene volver a pedir en unos segundos. */
  actualizando: boolean;
  /** Cuándo se buscaron imágenes por última vez (ISO), si ya se hizo. */
  sincronizadoEn: string | null;
  fuente: typeof NDVI_FUENTE;
}

export type NdviNivel = 'suelo' | 'bajo' | 'medio' | 'alto';

/** Lectura simple del valor: suelo desnudo o rastrojo, cultivo naciendo, en desarrollo o pleno. */
export function nivelNdvi(ndvi: number): NdviNivel {
  if (ndvi < 0.2) return 'suelo';
  if (ndvi < 0.4) return 'bajo';
  if (ndvi < 0.65) return 'medio';
  return 'alto';
}
