import { z } from 'zod';

export const CountryDto = z.object({
  code: z.string(),
  name: z.string(),
  campaignStartMonth: z.number().int().min(1).max(12),
});
export type CountryDto = z.infer<typeof CountryDto>;

export const AdminAreaDto = z.object({
  id: z.string().uuid(),
  countryCode: z.string(),
  level: z.number().int(),
  parentId: z.string().uuid().nullable(),
  name: z.string(),
});
export type AdminAreaDto = z.infer<typeof AdminAreaDto>;

export const AdminAreasQuery = z.object({
  country: z.string().length(2).toUpperCase(),
  level: z.coerce.number().int().min(1).max(2),
  parent: z.string().uuid().optional(),
});
export type AdminAreasQuery = z.infer<typeof AdminAreasQuery>;
