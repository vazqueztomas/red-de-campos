import { z } from 'zod';

export const AccessRequestStatus = z.enum(['pending', 'approved', 'rejected', 'cancelled']);
export type AccessRequestStatus = z.infer<typeof AccessRequestStatus>;

export const CreateAccessRequestInput = z.object({
  message: z.string().trim().max(1000).optional(),
});
export type CreateAccessRequestInput = z.infer<typeof CreateAccessRequestInput>;

/** `expiresInDays`: omitido = default del rol (30 lector, sin vencimiento editor); null = sin vencimiento. */
const ExpiresInDays = z.number().int().min(1).max(3650).nullable().optional();

export const DecideAccessRequestInput = z.object({
  decision: z.enum(['approve', 'reject']),
  role: z.enum(['lector', 'editor']).default('lector'),
  expiresInDays: ExpiresInDays,
});
export type DecideAccessRequestInput = z.infer<typeof DecideAccessRequestInput>;

export const DecideByTokenInput = z.object({
  token: z.string().min(10).max(200),
  decision: z.enum(['approve', 'reject']),
  expiresInDays: ExpiresInDays,
});
export type DecideByTokenInput = z.infer<typeof DecideByTokenInput>;

export const PreviewByTokenInput = z.object({ token: z.string().min(10).max(200) });
export type PreviewByTokenInput = z.infer<typeof PreviewByTokenInput>;

export const ListAccessRequestsQuery = z.object({
  status: AccessRequestStatus.default('pending'),
});
