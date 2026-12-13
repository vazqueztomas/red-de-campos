'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '@/lib/error-message';
import { type SaFlag, type SaHealth, superAdminApi } from './client';
import { btnSecondary, card, fmtFecha } from './shell';

function Estado({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={`rounded px-2 text-xs font-bold ${ok ? 'bg-cultivo-suave text-cultivo-oscuro' : 'bg-peligro-suave text-peligro'}`}
    >
      {ok ? '✓' : '✕'} {label}
    </span>
  );
}

function Fila({ title, ok, children }: { title: string; ok: boolean; children: React.ReactNode }) {
  const t = useTranslations('superadmin.sistema');
  return (
    <li className="flex flex-col gap-0.5 border-t border-linea py-2 first:border-t-0">
      <span className="flex flex-wrap items-center justify-between gap-2">
        <strong>{title}</strong>
        <Estado ok={ok} label={ok ? t('ok') : t('falla')} />
      </span>
      <span className="break-words text-sm text-tinta-2">{children}</span>
    </li>
  );
}

export function SuperAdminSistema() {
  const t = useTranslations('superadmin');
  const [h, setH] = useState<SaHealth | null>(null);
  const [flags, setFlags] = useState<SaFlag[] | null>(null);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(false);
    superAdminApi
      .health()
      .then(setH)
      .catch(() => setError(true));
    superAdminApi
      .flags()
      .then((r) => setFlags(r.items))
      .catch(() => setError(true));
  }, []);
  useEffect(load, [load]);

  const toggle = async (f: SaFlag) => {
    setNotice(null);
    try {
      setFlags((await superAdminApi.setFlag(f.key, !f.enabled)).items);
    } catch (e) {
      setNotice(errorMessage(t, 'errors', e, 'actionError'));
    }
  };
  const resetDemo = async () => {
    if (!window.confirm(t('sistema.demoConfirm'))) return;
    setNotice(null);
    try {
      await superAdminApi.resetDemo();
      setNotice(t('usuario.hecho'));
    } catch (e) {
      setNotice(errorMessage(t, 'errors', e, 'actionError'));
    }
  };

  if (error) return <p role="alert">{t('error')}</p>;
  if (!h || !flags) return <p>{t('loading')}</p>;
  const s = (k: string, v?: Record<string, string | number>) => t(`sistema.${k}`, v);

  return (
    <div className="flex flex-col gap-4" data-testid="superadmin-sistema">
      <section className={card}>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{s('saludTitle')}</h2>
          <button type="button" className={btnSecondary} onClick={load}>
            {s('recargar')}
          </button>
        </div>
        <ul>
          <Fila title={s('api')} ok={h.api.ok}>
            {h.api.entorno}
            {h.api.region && ` · ${h.api.region}`} · Node {h.api.node} ·{' '}
            {Math.round(h.api.uptimeSeg / 60)} min
          </Fila>
          <Fila title={s('db')} ok={h.db.ok}>
            {h.db.ok
              ? `${h.db.ms} ms · Postgres ${h.db.postgres} · PostGIS ${h.db.postgis ?? '—'}`
              : h.db.error}
          </Fila>
          <Fila title={s('storage')} ok={h.storage.ok}>
            {h.storage.driver} · {h.storage.ms} ms{h.storage.error && ` · ${h.storage.error}`}
          </Fila>
          <Fila title={s('email')} ok>
            {h.email.enabled ? h.email.driver : s('emailOff')}
          </Fila>
          <Fila
            title={s('cron')}
            ok={!h.cron.atrasado && h.cron.ok !== false && h.cron.secretConfigurado}
          >
            {h.cron.ultimaCorrida ? fmtFecha(h.cron.ultimaCorrida) : s('cronNunca')}
            {h.cron.atrasado && h.cron.ultimaCorrida && ` · ${s('cronAtrasado')}`}
            {!h.cron.secretConfigurado && ` · ${s('cronSinSecret')}`}
          </Fila>
          <Fila title={s('cola')} ok={h.cola.fallidos === 0}>
            {s('colaDetalle', { pendientes: h.cola.pendientes, fallidos: h.cola.fallidos })}
            {h.cola.fallidosPorTipo.length > 0 &&
              ` (${h.cola.fallidosPorTipo.map((f) => `${f.name}: ${f.n}`).join(', ')})`}
          </Fila>
          <Fila title={s('errores')} ok={h.errores.ultimas24h === 0}>
            {s('erroresDetalle', { dia: h.errores.ultimas24h, semana: h.errores.ultimos7d })}
            {h.errores.recientes.slice(0, 3).map((e) => (
              <span key={e.createdAt + e.route} className="block">
                {fmtFecha(e.createdAt)} · {e.method} {e.route}
                {e.message && ` · ${e.message}`}
              </span>
            ))}
          </Fila>
          <Fila title={s('deploy')} ok>
            {h.deploy.commit
              ? `${h.deploy.commit} · ${h.deploy.rama ?? ''} · ${h.deploy.mensaje ?? ''}`
              : s('deploySinDatos')}
          </Fila>
        </ul>
        <p className="mt-1 text-xs text-tinta-2">{fmtFecha(h.generadoEn)}</p>
      </section>

      <section className={`${card} flex flex-col gap-2`}>
        <h2 className="text-lg font-semibold">{s('flagsTitle')}</h2>
        <ul className="flex flex-col gap-3">
          {flags.map((f) => (
            <li key={f.key} className="flex items-start justify-between gap-3">
              <span className="flex flex-col">
                <strong>{f.label}</strong>
                <span className="text-sm text-tinta-2">{f.descripcion}</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={f.enabled}
                aria-label={f.label}
                data-testid={`flag-${f.key}`}
                onClick={() => void toggle(f)}
                className={`min-h-11 shrink-0 rounded border-[1.5px] px-3 font-semibold ${
                  f.enabled
                    ? 'border-cultivo bg-cultivo text-white'
                    : 'border-linea-fuerte bg-superficie'
                }`}
              >
                {f.enabled ? s('flagOn') : s('flagOff')}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className={`${card} flex flex-col gap-2`}>
        <h2 className="text-lg font-semibold">{s('demoTitle')}</h2>
        {h.modos.demo ? (
          <>
            <p className="text-sm">{s('demoText')}</p>
            <button type="button" className={btnSecondary} onClick={() => void resetDemo()}>
              {s('demoReset')}
            </button>
          </>
        ) : (
          <p className="text-sm">{s('demoOff')}</p>
        )}
      </section>
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
