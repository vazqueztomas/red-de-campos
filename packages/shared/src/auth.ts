import { z } from 'zod';

export const ActividadSchema = z.enum([
  'productor',
  'muestreador',
  'agronomo',
  'contratista',
  'otro',
]);
export type Actividad = z.infer<typeof ActividadSchema>;

export const EmailSchema = z.string().trim().toLowerCase().email().max(254);
export const PasswordSchema = z.string().min(10).max(200);

export const RegisterInput = z.object({
  email: EmailSchema,
  password: PasswordSchema,
  nombre: z.string().trim().min(1).max(120),
  actividad: ActividadSchema,
  acceptTerms: z.literal(true),
  aggregateDataOk: z.boolean().default(false),
});
export type RegisterInput = z.infer<typeof RegisterInput>;
export type RegisterInputRaw = z.input<typeof RegisterInput>;
