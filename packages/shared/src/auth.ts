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

export const LoginInput = z.object({
  email: EmailSchema,
  password: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof LoginInput>;

export const UpdateMeInput = z
  .object({
    nombre: z.string().trim().min(1).max(120),
    telefono: z.string().trim().max(40).nullable(),
    actividad: ActividadSchema,
    empresa: z.string().trim().max(120).nullable(),
    aggregateDataOk: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Sin cambios' });
export type UpdateMeInput = z.infer<typeof UpdateMeInput>;

export const TokenInput = z.object({ token: z.string().min(20).max(200) });
export type TokenInput = z.infer<typeof TokenInput>;

export const ForgotPasswordInput = z.object({ email: EmailSchema });
export type ForgotPasswordInput = z.infer<typeof ForgotPasswordInput>;

export const ResetPasswordInput = z.object({
  token: z.string().min(20).max(200),
  password: PasswordSchema,
});
export type ResetPasswordInput = z.infer<typeof ResetPasswordInput>;
