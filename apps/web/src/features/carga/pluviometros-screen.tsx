'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { btnPrimary, btnSecondary, inputCls } from '@/features/campo-form/ui';
import { ApiError, api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { paths } from '@/lib/routes';
import type { Pluviometro } from './types';
import { CargaGate } from './use-campo-carga';
import { parseNum } from './util';

export function PluviometrosScreen({ campoId }: { campoId: string }) {
  return (
    <CargaGate campoId={campoId} permiso="datos" testId="pluviometros">
      {() => <Gestion campoId={campoId} />}
    </CargaGate>
  );
}

interface Draft {
  id: string | null;
  name: string;
  lat: string;
  lng: string;
}

const EMPTY: Draft = { id: null, name: '', lat: '', lng: '' };

function Gestion({ campoId }: { campoId: string }) {
  const t = useTranslations('lluvias.pluviometros');
  const [items, setItems] = useState<Pluviometro[] | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [moviendo, setMoviendo] = useState<{ p: Pluviometro; destino: string } | null>(null);

  const base = `/campos/${campoId}/pluviometros`;

  const cargar = useCallback(async () => {
    try {
      setItems((await api<{ pluviometros: Pluviometro[] }>(base)).pluviometros);
    } catch (e) {
      setError(errorMessage(t, 'errores', e, 'errores.generico'));
      setItems([]);
    }
  }, [base, t]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  function fail(e: unknown) {
    setError(errorMessage(t, 'errores', e, 'errores.generico'));
  }

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    const name = draft.name.trim();
    if (!name) return setError(t('errores.nombreVacio'));
    const lat = parseNum(draft.lat);
    const lng = parseNum(draft.lng);
    const hayUno = lat !== null || lng !== null;
    if (
      hayUno &&
      (lat === null ||
        lng === null ||
        Number.isNaN(lat) ||
        Number.isNaN(lng) ||
        Math.abs(lat) > 90 ||
        Math.abs(lng) > 180)
    ) {
      return setError(t('errores.coordenadas'));
    }
    const body = { name, location: hayUno ? { lat: lat as number, lng: lng as number } : null };
    setBusy(true);
    try {
      if (draft.id) await api(`${base}/${draft.id}`, { method: 'PATCH', body });
      else await api(base, { method: 'POST', body });
      setDraft(EMPTY);
      await cargar();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function borrar(p: Pluviometro, moverA?: string) {
    setError(null);
    setBusy(true);
    try {
      await api(`${base}/${p.id}`, {
        method: 'DELETE',
        query: moverA ? { moverA } : undefined,
      });
      setMoviendo(null);
      await cargar();
    } catch (e) {
      // Con lluvias, la API exige elegir a dónde moverlas.
      if (e instanceof ApiError && e.code === 'pluviometro_con_lluvias') {
        setMoviendo({ p, destino: 'campo' });
      } else {
        fail(e);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl leading-tight">{t('titulo')}</h1>

      {items === null ? (
        <p role="status">{t('cargando')}</p>
      ) : items.length === 0 ? (
        <p>{t('vacio')}</p>
      ) : (
        <ul className="divide-y rounded border">
          {items.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <div>
                <p className="font-medium">{p.name}</p>
                <p className="text-sm text-tinta-2">
                  {p.location
                    ? t('ubicacion', {
                        lat: p.location.lat.toFixed(5),
                        lng: p.location.lng.toFixed(5),
                      })
                    : t('sinUbicacion')}
                </p>
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  className="underline"
                  onClick={() =>
                    setDraft({
                      id: p.id,
                      name: p.name,
                      lat: p.location ? String(p.location.lat) : '',
                      lng: p.location ? String(p.location.lng) : '',
                    })
                  }
                >
                  {t('editar')}
                </button>
                <button
                  type="button"
                  className="text-peligro underline"
                  disabled={busy}
                  onClick={() => borrar(p)}
                >
                  {t('borrar')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {moviendo && (
        <section
          role="alertdialog"
          aria-label={t('mover.titulo')}
          className="space-y-2 rounded border border-aviso-borde p-3"
        >
          <h2 className="font-semibold">{t('mover.titulo')}</h2>
          <p>{t('mover.cuerpo')}</p>
          <label className="block">
            <span className="text-sm font-semibold">{t('mover.destino')}</span>
            <select
              className={inputCls}
              value={moviendo.destino}
              onChange={(e) => setMoviendo({ ...moviendo, destino: e.target.value })}
            >
              <option value="campo">{t('mover.alCampo')}</option>
              {(items ?? [])
                .filter((x) => x.id !== moviendo.p.id)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
            </select>
          </label>
          <div className="flex gap-3">
            <button
              type="button"
              className={btnPrimary}
              disabled={busy}
              onClick={() => borrar(moviendo.p, moviendo.destino)}
            >
              {t('mover.confirmar')}
            </button>
            <button type="button" className={btnSecondary} onClick={() => setMoviendo(null)}>
              {t('mover.cancelar')}
            </button>
          </div>
        </section>
      )}

      <form onSubmit={guardar} className="space-y-3" noValidate>
        <h2 className="font-semibold">{draft.id ? t('editar') : t('agregar')}</h2>
        <label className="block">
          <span className="text-sm font-semibold">{t('nombre')}</span>
          <input
            className={inputCls}
            value={draft.name}
            maxLength={80}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-sm font-semibold">{t('latitud')}</span>
            <input
              className={inputCls}
              inputMode="decimal"
              value={draft.lat}
              onChange={(e) => setDraft({ ...draft, lat: e.target.value })}
            />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">{t('longitud')}</span>
            <input
              className={inputCls}
              inputMode="decimal"
              value={draft.lng}
              onChange={(e) => setDraft({ ...draft, lng: e.target.value })}
            />
          </label>
        </div>
        {error && (
          <p role="alert" className="text-sm text-peligro">
            {error}
          </p>
        )}
        <div className="flex gap-3">
          <button type="submit" className={btnPrimary} disabled={busy}>
            {draft.id ? t('guardar') : t('agregar')}
          </button>
          {draft.id && (
            <button type="button" className={btnSecondary} onClick={() => setDraft(EMPTY)}>
              {t('cancelar')}
            </button>
          )}
        </div>
      </form>
      <Link href={paths.campoCompleta(campoId)} className="underline">
        {t('volver')}
      </Link>
    </div>
  );
}
