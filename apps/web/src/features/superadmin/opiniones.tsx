'use client';

import { OPINION_TIPOS, type OpinionesResponse, type OpinionTipo } from '@campos/shared/opiniones';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '@/lib/error-message';
import { superAdminApi } from './client';
import { btnSecondary, card, fmtFecha, input } from './shell';
import { Pager } from './users';

const CARITAS = ['😞', '😕', '😐', '🙂', '😍'];

export function SuperAdminOpiniones() {
  const t = useTranslations('superadmin');
  const [leida, setLeida] = useState<'' | 'si' | 'no'>('no');
  const [tipo, setTipo] = useState<'' | OpinionTipo>('');
  const [puntaje, setPuntaje] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<OpinionesResponse | null>(null);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(false);
    superAdminApi
      .opiniones({
        leida: leida || undefined,
        tipo: tipo || undefined,
        puntaje: puntaje ? Number(puntaje) : undefined,
        page,
      })
      .then(setData)
      .catch(() => setError(true));
  }, [leida, tipo, puntaje, page]);
  useEffect(load, [load]);

  const marcar = async (id: string, valor: boolean) => {
    setNotice(null);
    try {
      await superAdminApi.marcarOpinion(id, valor);
      load();
    } catch (e) {
      setNotice(errorMessage(t, 'errors', e, 'actionError'));
    }
  };

  if (error) return <p role="alert">{t('error')}</p>;
  if (!data) return <p>{t('loading')}</p>;
  const r = data.resumen;
  const max = Math.max(1, ...Object.values(r.porPuntaje));

  return (
    <div className="flex flex-col gap-4" data-testid="superadmin-opiniones">
      <section className={`${card} flex flex-col gap-3`}>
        <div className="grid grid-cols-3 gap-2 text-center">
          <p>
            <strong className="block font-display text-2xl" data-testid="op-promedio">
              {r.promedio ?? '—'}
            </strong>
            <span className="text-sm text-tinta-2">{t('opiniones.promedio')}</span>
          </p>
          <p>
            <strong className="block font-display text-2xl">{r.total}</strong>
            <span className="text-sm text-tinta-2">{t('opiniones.total')}</span>
          </p>
          <p>
            <strong className="block font-display text-2xl">{r.sinLeer}</strong>
            <span className="text-sm text-tinta-2">{t('opiniones.sinLeer')}</span>
          </p>
        </div>
        <ul className="flex flex-col gap-1">
          {([5, 4, 3, 2, 1] as const).map((n) => {
            const v = r.porPuntaje[String(n) as '1'];
            return (
              <li key={n} className="flex items-center gap-2 text-sm">
                <span aria-hidden="true">{CARITAS[n - 1]}</span>
                <span className="w-4">{n}</span>
                <span className="h-3 flex-1 rounded bg-linea">
                  <span
                    className="block h-3 rounded bg-cultivo"
                    style={{ width: `${(v / max) * 100}%` }}
                  />
                </span>
                <span className="w-8 text-right">{v}</span>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t('opiniones.filtroLeida')}
          <select
            className={input}
            value={leida}
            onChange={(e) => {
              setLeida(e.target.value as '' | 'si' | 'no');
              setPage(1);
            }}
          >
            <option value="">{t('opiniones.todas')}</option>
            <option value="no">{t('opiniones.noLeidas')}</option>
            <option value="si">{t('opiniones.leidas')}</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t('opiniones.filtroTipo')}
          <select
            className={input}
            value={tipo}
            onChange={(e) => {
              setTipo(e.target.value as '' | OpinionTipo);
              setPage(1);
            }}
          >
            <option value="">{t('opiniones.cualquiera')}</option>
            {OPINION_TIPOS.map((v) => (
              <option key={v} value={v}>
                {t(`opiniones.tipos.${v}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t('opiniones.filtroPuntaje')}
          <select
            className={input}
            value={puntaje}
            onChange={(e) => {
              setPuntaje(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t('opiniones.cualquiera')}</option>
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {CARITAS[n - 1]} {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      {notice && <p role="alert">{notice}</p>}

      {data.items.length === 0 ? (
        <p>{t('opiniones.vacio')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.items.map((o) => (
            <li
              key={o.id}
              className={`${card} flex flex-col gap-2 ${o.leidaAt ? 'opacity-70' : ''}`}
              data-testid="opinion-item"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-lg font-bold">
                  <span aria-hidden="true">{CARITAS[o.puntaje - 1]}</span> {o.puntaje}/5 ·{' '}
                  {t(`opiniones.tipos.${o.tipo}`)}
                </span>
                <span className="text-sm text-tinta-2">{fmtFecha(o.createdAt)}</span>
              </div>
              <p className="whitespace-pre-wrap break-words">
                {o.mensaje ?? <em className="text-tinta-2">{t('opiniones.sinTexto')}</em>}
              </p>
              <p className="break-words text-sm text-tinta-2">
                {o.autor ? `${o.autor.nombre} · ${o.autor.email}` : t('opiniones.anonimo')}
                {o.pantalla && ` · ${t('opiniones.pantalla', { pantalla: o.pantalla })}`}
                {o.version && ` · ${t('opiniones.version', { version: o.version })}`}
              </p>
              {o.contactoOk && (
                <p className="text-sm font-semibold">
                  {t('opiniones.contactar')}
                  {o.contacto && ` · ${t('opiniones.contacto', { valor: o.contacto })}`}
                </p>
              )}
              <button
                type="button"
                className={`${btnSecondary} self-start`}
                onClick={() => void marcar(o.id, !o.leidaAt)}
              >
                {o.leidaAt ? t('opiniones.marcarNoLeida') : t('opiniones.marcarLeida')}
              </button>
            </li>
          ))}
        </ul>
      )}
      <Pager page={data.page} total={data.total} pageSize={data.pageSize} onPage={setPage} />
    </div>
  );
}
