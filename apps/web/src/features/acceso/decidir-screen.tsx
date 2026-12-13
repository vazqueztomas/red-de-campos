'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { type DecideResult, decideByToken, type PreviewByToken, previewByToken } from './api';
import { useErrorText } from './use-error-text';

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; preview: PreviewByToken }
  | { kind: 'done'; preview: PreviewByToken; result: DecideResult }
  | { kind: 'error'; message: string };

type Vencimiento = '30' | 'none';

/**
 * Pantalla del link del email. Abrirla (GET) solo muestra el resumen vía `preview-by-token`;
 * la decisión se toma únicamente al confirmar con un botón (`decide-by-token`). Los parámetros
 * `decision`/`dias` de los botones del email solo preseleccionan el vencimiento; nunca deciden.
 */
export function DecidirScreen() {
  const t = useTranslations('acceso.decidir');
  const errorText = useErrorText();
  const params = useSearchParams();
  const token = params.get('token');
  const [state, setState] = useState<State>(
    token ? { kind: 'loading' } : { kind: 'error', message: t('sinToken') },
  );
  const [venc, setVenc] = useState<Vencimiento>(params.get('dias') === '0' ? 'none' : '30');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  function messageFor(e: unknown) {
    if (e instanceof ApiError && e.status === 400) return t('tokenInvalido');
    if (e instanceof ApiError && e.status === 409) return t('yaDecidida');
    return errorText(e);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: solo depende del token
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    previewByToken(token)
      .then((preview) => !cancelled && setState({ kind: 'ready', preview }))
      .catch((e) => !cancelled && setState({ kind: 'error', message: messageFor(e) }));
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function decide(decision: 'approve' | 'reject') {
    if (!token || state.kind !== 'ready') return;
    setBusy(true);
    setActionError(null);
    try {
      const expiresInDays = decision === 'approve' ? (venc === '30' ? 30 : null) : undefined;
      const result = await decideByToken(token, decision, expiresInDays);
      setState({ kind: 'done', preview: state.preview, result });
    } catch (e) {
      const msg = messageFor(e);
      if (e instanceof ApiError && (e.status === 400 || e.status === 409)) {
        setState({ kind: 'error', message: msg });
      } else {
        setActionError(msg);
        setBusy(false);
      }
    }
  }

  return (
    <main className="mx-auto max-w-md p-6" data-testid="acceso-decidir">
      <h1 className="mb-4 text-xl font-semibold">{t('titulo')}</h1>

      {state.kind === 'loading' && <p role="status">{t('cargando')}</p>}

      {state.kind === 'error' && (
        <p role="alert" className="text-peligro">
          {state.message}
        </p>
      )}

      {state.kind === 'ready' && (
        <div className="flex flex-col gap-4">
          <p className="font-medium">
            {t('resumen', {
              nombre: state.preview.solicitante.nombre,
              campo: state.preview.campo.name,
            })}
          </p>
          <ul className="text-sm">
            {state.preview.solicitante.actividad && (
              <li>{t('actividad', { actividad: state.preview.solicitante.actividad })}</li>
            )}
            {state.preview.solicitante.empresa && (
              <li>{t('empresa', { empresa: state.preview.solicitante.empresa })}</li>
            )}
          </ul>
          <blockquote className="rounded border-l-4 p-2 text-sm">
            <strong>{t('mensaje')}: </strong>
            {state.preview.message ?? t('sinMensaje')}
          </blockquote>
          <fieldset className="flex flex-col gap-1 text-sm">
            <legend className="mb-1 font-medium">{t('vencimiento')}</legend>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="vencimiento"
                checked={venc === '30'}
                onChange={() => setVenc('30')}
              />
              {t('dias30')}
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="vencimiento"
                checked={venc === 'none'}
                onChange={() => setVenc('none')}
              />
              {t('sinVencimiento')}
            </label>
            <p className="text-tinta-2">{t('rolAviso')}</p>
          </fieldset>
          {actionError && (
            <p role="alert" className="text-sm text-peligro">
              {actionError}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => decide('approve')}
              className="inline-flex min-h-12 items-center justify-center rounded bg-cultivo px-4 py-2 font-semibold text-white disabled:opacity-60"
            >
              {busy ? t('procesando') : t('aprobar')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => decide('reject')}
              className="inline-flex min-h-12 items-center justify-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 py-2 font-semibold disabled:opacity-60"
            >
              {t('rechazar')}
            </button>
          </div>
        </div>
      )}

      {state.kind === 'done' && (
        <p role="status" data-testid="decidir-resultado">
          {t(state.result.status === 'approved' ? 'aprobada' : 'rechazada', {
            nombre: state.preview.solicitante.nombre,
          })}
        </p>
      )}
    </main>
  );
}
