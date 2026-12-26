'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { btnPrimario, btnSecundario, Pantalla, Tarjeta } from '@/components/layout/pantalla';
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
    <Pantalla titulo={t('titulo')} marca data-testid="acceso-decidir">
      {state.kind === 'loading' && <p role="status">{t('cargando')}</p>}

      {state.kind === 'error' && (
        <Tarjeta tono="aviso">
          <p role="alert" className="text-lg">
            {state.message}
          </p>
        </Tarjeta>
      )}

      {state.kind === 'ready' && (
        <Tarjeta className="flex flex-col gap-4">
          <p className="text-xl font-semibold">
            {t('resumen', {
              nombre: state.preview.solicitante.nombre,
              campo: state.preview.campo.name,
            })}
          </p>
          <ul className="text-base text-tinta-2">
            {state.preview.solicitante.actividad && (
              <li>{t('actividad', { actividad: state.preview.solicitante.actividad })}</li>
            )}
            {state.preview.solicitante.empresa && (
              <li>{t('empresa', { empresa: state.preview.solicitante.empresa })}</li>
            )}
          </ul>
          <blockquote className="rounded border-l-4 border-cultivo bg-fondo p-3 text-base">
            <strong>{t('mensaje')}: </strong>
            {state.preview.message ?? t('sinMensaje')}
          </blockquote>
          <fieldset className="flex flex-col gap-1 text-base">
            <legend className="mb-1 font-semibold">{t('vencimiento')}</legend>
            <label className="flex min-h-12 items-center gap-3">
              <input
                type="radio"
                name="vencimiento"
                checked={venc === '30'}
                onChange={() => setVenc('30')}
              />
              {t('dias30')}
            </label>
            <label className="flex min-h-12 items-center gap-3">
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
            <p role="alert" className="text-base font-medium text-peligro">
              {actionError}
            </p>
          )}
          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => decide('approve')}
              className={btnPrimario}
            >
              {busy ? t('procesando') : t('aprobar')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => decide('reject')}
              className={btnSecundario}
            >
              {t('rechazar')}
            </button>
          </div>
        </Tarjeta>
      )}

      {state.kind === 'done' && (
        <Tarjeta tono="cultivo">
          <p role="status" data-testid="decidir-resultado" className="text-lg font-semibold">
            {t(state.result.status === 'approved' ? 'aprobada' : 'rechazada', {
              nombre: state.preview.solicitante.nombre,
            })}
          </p>
        </Tarjeta>
      )}
    </Pantalla>
  );
}
