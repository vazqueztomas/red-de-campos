import type { LluviaInput } from '@campos/shared/lluvias';
import { ApiError, api } from '@/lib/api';

/**
 * Envío de UNA lluvia. Está aislado a propósito: la outbox offline (9.3) se engancha acá.
 * `lluviaId` lo genera el cliente (`crypto.randomUUID()`); el PUT es idempotente por id.
 * Para reemplazar una lluvia duplicada se vuelve a llamar con `lluviaId` = id de la existente.
 */
export interface SubmitLluviaInput {
  campoId: string;
  lluviaId: string;
  fecha: string;
  mm: number;
  pluviometroId?: string | null;
  nota?: string | null;
}

export interface LluviaGuardada {
  id: string;
  fecha: string;
  mm: number;
  pluviometroId: string | null;
}

export type SubmitLluviaResult =
  | { ok: true; lluvia: LluviaGuardada }
  /** 409 `lluvia_duplicada_fecha`: `existente` es la lluvia que ya ocupa esa fecha (si se pudo leer). */
  | { ok: false; kind: 'duplicada'; existente: LluviaGuardada | null }
  /** Sin conexión con el servidor (la outbox puede encolar este caso). */
  | { ok: false; kind: 'network'; error: ApiError }
  | { ok: false; kind: 'error'; error: unknown };

/** Busca la lluvia que ya ocupa `fecha` (para el mismo pluviómetro o para el campo entero). */
export async function buscarLluviaExistente(
  campoId: string,
  fecha: string,
  pluviometroId: string | null,
): Promise<LluviaGuardada | null> {
  try {
    const res = await api<{ lluvias: LluviaGuardada[] }>(`/campos/${campoId}/lluvias`, {
      query: { desde: fecha, hasta: fecha, pluviometro: pluviometroId ?? 'campo' },
    });
    return res.lluvias.find((l) => l.fecha === fecha) ?? null;
  } catch {
    return null;
  }
}

export async function submitLluvia(input: SubmitLluviaInput): Promise<SubmitLluviaResult> {
  const body: LluviaInput = {
    fecha: input.fecha,
    mm: input.mm,
    pluviometroId: input.pluviometroId ?? null,
    ...(input.nota ? { nota: input.nota } : {}),
  };
  try {
    const lluvia = await api<LluviaGuardada>(`/campos/${input.campoId}/lluvias/${input.lluviaId}`, {
      method: 'PUT',
      body,
    });
    return { ok: true, lluvia };
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.code === 'lluvia_duplicada_fecha') {
        const existente = await buscarLluviaExistente(
          input.campoId,
          input.fecha,
          input.pluviometroId ?? null,
        );
        return { ok: false, kind: 'duplicada', existente };
      }
      if (error.code === 'network_error') return { ok: false, kind: 'network', error };
    }
    return { ok: false, kind: 'error', error };
  }
}

/** Nuevo id de lluvia generado en el cliente. */
export function nuevoLluviaId(): string {
  return crypto.randomUUID();
}
