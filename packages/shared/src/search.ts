import { z } from 'zod';
import type { PublicCampo } from './campos';

export const SEARCH_PAGE_SIZE = 20;
export const SEARCH_MAX_RADIUS_KM = 200;
export const SEARCH_DEFAULT_RADIUS_KM = 50;

/** Query string de `GET /v1/search/campos`. `lat` y `lng` van juntos; el radio máximo es 200 km. */
export const SearchQuery = z
  .object({
    q: z.string().trim().min(1).max(100).optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    radiusKm: z.coerce
      .number()
      .positive()
      .max(SEARCH_MAX_RADIUS_KM)
      .default(SEARCH_DEFAULT_RADIUS_KM),
    area1Id: z.string().uuid().optional(),
    area2Id: z.string().uuid().optional(),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), {
    message: 'lat y lng deben enviarse juntos',
    path: ['lat'],
  });
export type SearchQuery = z.infer<typeof SearchQuery>;

export interface SearchResponse {
  items: PublicCampo[];
  offset: number;
  /** Hay más resultados después de esta página. */
  hasMore: boolean;
}
