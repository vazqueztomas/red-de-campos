import type { FullCampo } from '@campos/shared/campos';
import type { MemberRole } from '@campos/shared/members';

/** Item de `GET /v1/me/campos`: la ficha completa más el rol vigente y su vencimiento. */
export interface MiCampo extends FullCampo {
  role: MemberRole;
  expiresAt: string | null;
}

const DAY_MS = 86_400_000;

/** Días enteros (redondeados hacia arriba) hasta el vencimiento; null si no vence. */
export function daysUntil(expiresAt: string | null, now: Date): number | null {
  if (!expiresAt) return null;
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now.getTime()) / DAY_MS));
}

/**
 * Lo que el inicio sabe de un campo. `null` = no se pudo consultar (sin señal o sin permiso):
 * nunca se inventa un valor ni se lo confunde con "no hay nada cargado".
 */
export interface CampoResumen {
  /** Última lluvia cargada en los últimos 120 días (`undefined` = no hay ninguna en ese período). */
  ultimaLluvia: { fecha: string; mm: number } | null | undefined;
  /** Lluvia acumulada del mes en curso. */
  mesMm: number | null;
  /** El campo tiene lluvias en más de un pluviómetro (el mes es el del que más acumuló). */
  variosPluviometros?: boolean;
  /** Días desde la última lluvia de 10 mm o más (null si no se sabe o no hubo). */
  diasDesdeLluviaFuerte: number | null;
  /** Fecha del análisis de suelo más reciente (`undefined` = no hay ninguno). */
  ultimoAnalisis: string | null | undefined;
  /** Solicitudes de acceso esperando respuesta (solo responsable). */
  solicitudesPendientes: number | null;
  /** Si el responsable ya invitó o dio acceso a alguien (solo responsable). */
  invito: boolean | null;
}

export interface HomeData {
  items: MiCampo[];
  resumenes: Record<string, CampoResumen>;
  noLeidas: number;
}
