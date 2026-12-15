import { z } from 'zod';
import { UuidSchema } from './ids';

export const INFORME_SECCIONES = ['lluvias', 'cultivos', 'suelo', 'novedades'] as const;
export type InformeSeccion = (typeof INFORME_SECCIONES)[number];

const Fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (YYYY-MM-DD)');

/** Query de `GET /v1/campos/:id/informe`. Sin período: campaña actual del campo. */
export const InformeQuery = z
  .object({
    formato: z.enum(['pdf', 'csv']).default('pdf'),
    /** Lista separada por comas. Sin el parámetro: todas. */
    secciones: z
      .string()
      .optional()
      .transform((s) => (s ? s.split(',').map((x) => x.trim()) : [...INFORME_SECCIONES]))
      .pipe(z.array(z.enum(INFORME_SECCIONES)).min(1)),
    /** `2025/26`, `2026`, `actual` o `anterior`. Se ignora si vienen `desde` y `hasta`. */
    campana: z
      .string()
      .regex(/^(\d{4}(\/\d{2})?|actual|anterior)$/, 'Campaña inválida')
      .optional(),
    desde: Fecha.optional(),
    hasta: Fecha.optional(),
  })
  .refine((q) => (q.desde === undefined) === (q.hasta === undefined), {
    message: 'Indicá desde y hasta juntos',
    path: ['desde'],
  })
  .refine((q) => !q.desde || !q.hasta || q.desde <= q.hasta, {
    message: 'El período es inválido',
    path: ['desde'],
  });
export type InformeQuery = z.infer<typeof InformeQuery>;

export const InformeParams = z.object({ id: UuidSchema });
