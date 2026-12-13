import { z } from 'zod';

/** Personas del modo demo (solo para cuentas habilitadas por `DEMO_ALLOWED_EMAILS`). */
export const DemoPersona = z.enum(['responsable', 'muestreador']);
export type DemoPersona = z.infer<typeof DemoPersona>;

/** Dominio reservado (RFC 2606): ningún email a estas cuentas sale a internet. */
export const DEMO_EMAIL_DOMAIN = 'demo.tranquera.invalid';

export const isDemoEmail = (email: string) =>
  email.trim().toLowerCase().endsWith(`@${DEMO_EMAIL_DOMAIN}`);

export const DemoEnterInput = z.object({ persona: DemoPersona });
export type DemoEnterInput = z.infer<typeof DemoEnterInput>;

export const DemoUnlockInput = z.object({ key: z.string().min(1).max(200) });
export type DemoUnlockInput = z.infer<typeof DemoUnlockInput>;

export const DemoStatus = z.object({
  /** Persona activa, o null si la sesión es la cuenta real. */
  active: DemoPersona.nullable(),
  /** Email de la cuenta real que abrió el modo demo. */
  originEmail: z.string(),
  personas: z.array(
    z.object({
      key: DemoPersona,
      nombre: z.string(),
      descripcion: z.string(),
    }),
  ),
  /** Campos demo (vacío hasta la primera entrada, que los crea). */
  campos: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type DemoStatus = z.infer<typeof DemoStatus>;
