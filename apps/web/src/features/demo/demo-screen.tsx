'use client';

import type { DemoPersona, DemoStatus } from '@campos/shared/demo';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Pantalla } from '@/components/layout/pantalla';
import { ApiError } from '@/lib/api';
import { paths } from '@/lib/routes';
import { demoApi, reloadAs } from './client';

type State =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'locked' }
  | { kind: 'error' }
  | { kind: 'ready'; data: DemoStatus };

const btn =
  'inline-flex min-h-14 w-full items-center justify-center rounded border-[1.5px] px-4 py-2 text-lg font-semibold disabled:opacity-50 sm:w-auto';

function stateFromError(e: unknown): State {
  if (e instanceof ApiError && e.status === 404) return { kind: 'unavailable' };
  if (e instanceof ApiError && e.code === 'demo_locked') return { kind: 'locked' };
  return { kind: 'error' };
}

function UnlockForm({ onUnlocked }: { onUnlocked: (d: DemoStatus) => void }) {
  const t = useTranslations('demo.locked');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onUnlocked(await demoApi.unlock(key));
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429 ? t('tooMany') : t('invalid'));
      setBusy(false);
    }
  };
  return (
    <Pantalla titulo={t('title')} intro={t('text')} marca data-testid="demo-locked">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 font-semibold">
          {t('label')}
          <input
            type="password"
            autoComplete="off"
            required
            value={key}
            onChange={(e) => setKey(e.target.value)}
            className="min-h-14 rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 text-lg font-normal"
          />
        </label>
        <button
          type="submit"
          className={`${btn} border-cultivo bg-cultivo text-white`}
          disabled={busy}
        >
          {t('submit')}
        </button>
      </form>
      {error && (
        <p role="alert" className="text-base font-medium text-peligro">
          {error}
        </p>
      )}
    </Pantalla>
  );
}

export function DemoScreen() {
  const t = useTranslations('demo');
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    demoApi
      .status()
      .then((data) => setState({ kind: 'ready', data }))
      .catch((e) => setState(stateFromError(e)));
  }, []);

  if (state.kind === 'loading')
    return (
      <main className="mx-auto max-w-2xl p-4 text-lg" role="status">
        {t('loading')}
      </main>
    );
  if (state.kind === 'unavailable') {
    return (
      <main className="mx-auto max-w-2xl p-4 text-lg" data-testid="demo-unavailable">
        {t('unavailable')}
      </main>
    );
  }
  if (state.kind === 'locked') {
    return <UnlockForm onUnlocked={(data) => setState({ kind: 'ready', data })} />;
  }
  if (state.kind === 'error')
    return (
      <main className="mx-auto max-w-2xl p-4 text-lg text-peligro" role="alert">
        {t('error')}
      </main>
    );

  const { data } = state;
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
    } catch {
      setNotice(t('error'));
      setBusy(false);
    }
  };
  const enter = (p: DemoPersona) =>
    run(async () => {
      await demoApi.enter(p);
      await reloadAs(paths.home());
    });
  const exit = () =>
    run(async () => {
      await demoApi.exit();
      await reloadAs(paths.home());
    });
  const reset = () => {
    if (!window.confirm(t('resetConfirm'))) return;
    void run(async () => {
      const next = await demoApi.reset();
      setState({ kind: 'ready', data: next });
      setNotice(t('resetDone'));
      setBusy(false);
    });
  };

  const activeNombre = data.personas.find((p) => p.key === data.active)?.nombre;

  return (
    <Pantalla titulo={t('title')} intro={t('intro')} ancho="lg" marca data-testid="demo-screen">
      <div className="flex flex-col gap-1 text-base">
        <p>{t('originAs', { email: data.originEmail })}</p>
        {activeNombre && (
          <p className="font-semibold text-cultivo">{t('activeAs', { nombre: activeNombre })}</p>
        )}
      </div>

      <ul className="flex flex-col gap-3">
        {data.personas.map((p) => (
          <li
            key={p.key}
            className="flex flex-col gap-2 rounded border-[1.5px] border-linea-fuerte bg-superficie p-4 text-lg"
          >
            <div className="flex items-center justify-between gap-2">
              <strong>
                {t(`personas.${p.key}`)} · {p.nombre}
              </strong>
              {data.active === p.key && (
                <span className="rounded bg-paja px-2 py-0.5 text-sm font-bold text-tinta">
                  {t('personaActive')}
                </span>
              )}
            </div>
            <p className="text-base text-tinta-2">{p.descripcion}</p>
            <button
              type="button"
              className={`${btn} border-cultivo bg-cultivo text-white`}
              disabled={busy || data.active === p.key}
              onClick={() => void enter(p.key)}
              data-testid={`demo-enter-${p.key}`}
            >
              {busy ? t('switching') : t('enter', { nombre: p.nombre })}
            </button>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-2 sm:flex-row">
        {data.active && (
          <button
            type="button"
            className={`${btn} border-linea-fuerte bg-superficie`}
            disabled={busy}
            onClick={() => void exit()}
            data-testid="demo-exit"
          >
            {t('exit')}
          </button>
        )}
        <button
          type="button"
          className={`${btn} border-linea-fuerte bg-superficie`}
          disabled={busy}
          onClick={reset}
          data-testid="demo-reset"
        >
          {t('reset')}
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}

      <section className="flex flex-col gap-2">
        <h2 className="text-xl">{t('camposTitle')}</h2>
        {data.campos.length === 0 ? (
          <p className="text-sm text-tinta-2">{t('camposEmpty')}</p>
        ) : (
          <ul className="overflow-hidden rounded border-[1.5px] border-linea-fuerte bg-superficie">
            {data.campos.map((c) => (
              <li
                key={c.id}
                className="flex min-h-14 items-center border-b border-linea px-4 text-lg last:border-b-0"
              >
                {data.active ? (
                  <Link href={paths.campo(c.id)} className="underline">
                    {c.name}
                  </Link>
                ) : (
                  c.name
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </Pantalla>
  );
}
