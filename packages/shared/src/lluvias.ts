import { z } from 'zod';

const Fecha = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (YYYY-MM-DD)')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'Fecha inválida');

/** Cuerpo de `PUT /campos/:id/lluvias/:lluviaId` (el id lo genera el cliente). */
export const LluviaInput = z.object({
  fecha: Fecha,
  mm: z.number().min(0).max(500),
  pluviometroId: z.string().uuid().nullish(),
  nota: z.string().trim().max(500).nullish(),
});
export type LluviaInput = z.infer<typeof LluviaInput>;

export const LluviasQuery = z.object({
  desde: Fecha.optional(),
  hasta: Fecha.optional(),
  /** UUID de un pluviómetro o `campo` (lluvias sin pluviómetro). Sin el parámetro: todas. */
  pluviometro: z.union([z.string().uuid(), z.literal('campo')]).optional(),
});
export type LluviasQuery = z.infer<typeof LluviasQuery>;

/** `2025/26` (campaña que cruza el año) o `2026` (inicio en enero). */
export const CampanaSchema = z.string().regex(/^\d{4}(\/\d{2})?$/, 'Campaña inválida');

export const AcumuladosQuery = z.object({
  campana: CampanaSchema.optional(),
  pluviometro: z.union([z.string().uuid(), z.literal('campo')]).optional(),
});
export type AcumuladosQuery = z.infer<typeof AcumuladosQuery>;

export const PluviometroInput = z.object({
  name: z.string().trim().min(1).max(80),
  location: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .nullish(),
});
export type PluviometroInput = z.infer<typeof PluviometroInput>;

/** `?moverA=<uuid de otro pluviómetro | campo>` al borrar un pluviómetro con lluvias. */
export const DeletePluviometroQuery = z.object({
  moverA: z.union([z.string().uuid(), z.literal('campo')]).optional(),
});
