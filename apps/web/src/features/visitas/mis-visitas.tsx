'use client';

import { type VisitasPage, VisitasPageSchema } from '@campos/shared/visitas';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { btnSecondary } from '@/features/campo-form/ui';
import { flushTodo } from '@/features/outbox/flush-all';
import { useVisitasPendientes } from '@/features/outbox/use-visitas-pendientes';
import { api } from '@/lib/api';
import { descartarVisita, reintentarVisita } from '@/lib/offline/visitas';
import { VisitaCard } from './visita-card';

/** Historial del muestreador: lo pendiente en el celular arriba y lo ya enviado abajo. */
export function MisVisitas() {
  const t = useTranslations('visitas');
  const pendientes = useVisitasPendientes();
  const [items, setItems] = useState<VisitasPage['visitas']>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'error'>('cargando');

  const cargar = useCallback(async (desde?: string) => {
    try {
      const qs = desde ? `?cursor=${encodeURIComponent(desde)}` : '';
      const page = await api('/me/visitas' + qs, { schema: VisitasPageSchema });
      setItems((cur) => (desde ? [...cur, ...page.visitas] : page.visitas));
      setCursor(page.nextCursor);
      setEstado('ok');
    } catch {
      setEstado('error');
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // Cuando algo pendiente se envía, se refresca la lista del servidor.
  const nPend = pendientes.length;
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo reacciona al cambio de cantidad
  useEffect(() => {
    void cargar();
  }, [nPend]);

  return (
    <main className="mx-auto max-w-xl space-y-4 p-4" data-testid="mis-visitas-pantalla">
      <h1 className="text-2xl leading-tight">{t('mias.titulo')}</h1>

      {pendientes.length > 0 && (
        <ul className="space-y-2" data-testid="visitas-pendientes">
          {pendientes.map((v) => (
            <li key={v.id} className="rounded border-[1.5px] bg-aviso p-3 text-sm text-aviso-tinta">
              <p className="font-semibold">
                {new Date(v.visitadaAt).toLocaleString('es-AR')} ·{' '}
                {v.status === 'error' ? t('item.error') : t('item.pendiente')}
              </p>
              {v.nota && <p className="mt-1 whitespace-pre-wrap">{v.nota}</p>}
              <p className="text-xs">{t('item.fotos', { n: v.fotos.length })}</p>
              {v.status === 'error' && (
                <p className="text-peligro">
                  {t('item.motivo', { motivo: v.errorMessage ?? v.errorCode ?? '' })}
                </p>
              )}
              <div className="mt-2 flex gap-3">
                {v.status === 'error' && (
                  <button
                    type="button"
                    className={btnSecondary}
                    onClick={() => reintentarVisita(v.id).then(() => flushTodo())}
                  >
                    {t('item.reintentar')}
                  </button>
                )}
                <button
                  type="button"
                  className={btnSecondary}
                  onClick={() => descartarVisita(v.id)}
                >
                  {t('item.descartar')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {estado === 'cargando' && <p role="status">{t('mias.cargando')}</p>}
      {estado === 'error' && items.length === 0 && (
        <p role="alert" className="text-peligro">
          {t('mias.error')}
        </p>
      )}
      {estado === 'ok' && items.length === 0 && pendientes.length === 0 && (
        <p className="text-sm text-tinta-2">{t('mias.vacio')}</p>
      )}
      {items.length > 0 && (
        <ul className="space-y-3">
          {items.map((v) => (
            <VisitaCard key={v.id} visita={v} />
          ))}
        </ul>
      )}
      {cursor && (
        <button type="button" className={btnSecondary} onClick={() => cargar(cursor)}>
          {t('mias.masAntiguas')}
        </button>
      )}
    </main>
  );
}
