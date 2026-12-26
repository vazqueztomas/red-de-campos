'use client';

import { type VisitasPage, VisitasPageSchema } from '@campos/shared/visitas';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { btnPrimary, btnSecondary, inputCls } from '@/features/campo-form/ui';
import type { LoteLite } from '@/features/carga/types';
import { type CampoRol, CargaGate } from '@/features/carga/use-campo-carga';
import { api } from '@/lib/api';
import { paths } from '@/lib/routes';
import { VisitaCard } from './visita-card';
import { VisitasMapaLazy } from './visitas-mapa-lazy';

/** Bitácora del campo: el responsable y los editores ven todo; el muestreador, solo lo suyo. */
export function Bitacora({ campoId }: { campoId: string }) {
  return (
    <CargaGate campoId={campoId} permiso="novedad" testId="bitacora">
      {(campo, rol) => <BitacoraLista campoId={campoId} campoNombre={campo.name} rol={rol} />}
    </CargaGate>
  );
}

function BitacoraLista({
  campoId,
  campoNombre,
  rol,
}: {
  campoId: string;
  campoNombre: string;
  rol: CampoRol;
}) {
  const t = useTranslations('visitas');
  const veTodo = rol !== 'lector';
  const [items, setItems] = useState<VisitasPage['visitas']>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'error'>('cargando');
  const [lotes, setLotes] = useState<LoteLite[]>([]);
  const [loteId, setLoteId] = useState('');
  const [authorId, setAuthorId] = useState('');
  const [autores, setAutores] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    api<{ lotes: LoteLite[] }>(`/campos/${campoId}/lotes`)
      .then((r) => setLotes(r.lotes))
      .catch(() => {});
  }, [campoId]);

  const cargar = useCallback(
    async (desde?: string) => {
      try {
        const qs = new URLSearchParams({ limit: '20' });
        if (desde) qs.set('cursor', desde);
        if (loteId) qs.set('loteId', loteId);
        if (authorId) qs.set('authorId', authorId);
        const page = await api(`/campos/${campoId}/visitas?${qs}`, { schema: VisitasPageSchema });
        setItems((cur) => (desde ? [...cur, ...page.visitas] : page.visitas));
        setCursor(page.nextCursor);
        setAutores((cur) => {
          const next = new Map(cur);
          for (const v of page.visitas) next.set(v.authorId, v.authorNombre);
          return next;
        });
        setEstado('ok');
      } catch {
        setEstado('error');
      }
    },
    [campoId, loteId, authorId],
  );

  useEffect(() => {
    setEstado('cargando');
    void cargar();
  }, [cargar]);

  async function borrar(id: string) {
    if (!window.confirm(t('bitacora.confirmarBorrar'))) return;
    await api(`/campos/${campoId}/visitas/${id}`, { method: 'DELETE' });
    setItems((cur) => cur.filter((v) => v.id !== id));
  }

  const hayUbicacion = useMemo(() => items.some((v) => v.ubicacion), [items]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl leading-tight">{t('bitacora.titulo')}</h1>
        <p className="text-sm text-tinta-2">
          {campoNombre} · {veTodo ? t('bitacora.todas') : t('bitacora.propias')}
        </p>
      </div>
      <Link href={paths.visitaNueva(campoId)} className={btnPrimary}>
        {t('bitacora.registrar')}
      </Link>

      <div className="grid grid-cols-2 gap-3">
        {lotes.length > 0 && (
          <label className="block">
            <span className="text-sm font-semibold">{t('bitacora.filtroLote')}</span>
            <select className={inputCls} value={loteId} onChange={(e) => setLoteId(e.target.value)}>
              <option value="">{t('bitacora.todos')}</option>
              {lotes.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {veTodo && autores.size > 1 && (
          <label className="block">
            <span className="text-sm font-semibold">{t('bitacora.filtroAutor')}</span>
            <select
              className={inputCls}
              value={authorId}
              onChange={(e) => setAuthorId(e.target.value)}
            >
              <option value="">{t('bitacora.todos')}</option>
              {[...autores].map(([id, nombre]) => (
                <option key={id} value={id}>
                  {nombre}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {veTodo && hayUbicacion && (
        <section aria-label={t('bitacora.mapa')} data-testid="bitacora-mapa">
          <VisitasMapaLazy visitas={items} />
        </section>
      )}

      {estado === 'cargando' && <p role="status">{t('bitacora.cargando')}</p>}
      {estado === 'error' && (
        <p role="alert" className="text-peligro">
          {t('bitacora.error')}
        </p>
      )}
      {estado === 'ok' && items.length === 0 && (
        <p className="text-sm text-tinta-2">{t('bitacora.vacio')}</p>
      )}
      <ul className="space-y-3">
        {items.map((v) => (
          <VisitaCard
            key={v.id}
            visita={v}
            mostrarAutor={veTodo}
            acciones={
              v.editable && (
                <button
                  type="button"
                  className="mt-2 text-xs underline"
                  onClick={() => borrar(v.id)}
                >
                  {t('bitacora.borrar')}
                </button>
              )
            }
          />
        ))}
      </ul>
      {cursor && (
        <button type="button" className={btnSecondary} onClick={() => cargar(cursor)}>
          {t('bitacora.verMas')}
        </button>
      )}
    </div>
  );
}
