import type {
  ForgotPasswordInput,
  LoginInput,
  RegisterInputRaw,
  ResetPasswordInput,
} from '@campos/shared/auth';
import { api } from '@/lib/api';

/** Versión de los términos que se muestra al registrarse (la API guarda la suya en `consents`). */
export const TERMS_VERSION = process.env.NEXT_PUBLIC_TERMS_VERSION ?? '2026-12';

export const registerRequest = (body: RegisterInputRaw) =>
  api('/auth/register', { method: 'POST', body });
export const loginRequest = (body: LoginInput) => api('/auth/login', { method: 'POST', body });
export const forgotPasswordRequest = (body: ForgotPasswordInput) =>
  api('/auth/forgot-password', { method: 'POST', body });
export const resetPasswordRequest = (body: ResetPasswordInput) =>
  api('/auth/reset-password', { method: 'POST', body });
export const verifyEmailRequest = (token: string) =>
  api('/auth/verify-email', { method: 'POST', body: { token } });
export const resendVerificationRequest = () => api('/auth/resend-verification', { method: 'POST' });

/** Solo rutas internas: evita open redirects vía `?next=`. */
export function safeNext(next: string | null | undefined): string {
  if (!next?.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/';
  return next;
}
