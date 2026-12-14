'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { paths } from '@/lib/routes';
import { daysUntil, type MiCampo } from './types';

function CampoRow({ campo, now }: { campo: MiCampo; now: Date }) {
  const t = useTranslations('home');
  const days = daysUntil(campo.expiresAt, now);
  return (
    <li className="flex items-center justify-between gap-3 rounded border-[1.5px] bg-superficie p-3">
      <Link href={paths.campoCompleta(campo.id)} className="min-w-0 flex-1">
        <span className="block truncate text-lg font-bold">{campo.name}</span>
        <span className="block truncate text-sm text-tinta-2">
          {campo.localidad}
          {campo.area1 ? `, ${campo.area1.name}` : ''}
        </span>
      </Link>
      <span className="flex shrink-0 items-center gap-2 text-xs">
        <span data-testid="role">{t(`role.${campo.role}`)}</span>
        {days !== null && (
          <span
            data-testid="expiry-badge"
            className="rounded-md bg-aviso px-2 py-0.5 font-bold text-aviso-tinta"
          >
            {t('expires.badge', { days })}
          </span>
        )}
      </span>
    </li>
  );
}

function Section({
  title,
  items,
  empty,
  now,
  testId,
  action,
}: {
  title: string;
  items: MiCampo[];
  empty: string;
  now: Date;
  testId: string;
  action?: React.ReactNode;
}) {
  return (
    <section className="mt-6" data-testid={testId}>
      <div className="flex items-center justify-between">
        <h2 className="text-xl">{title}</h2>
        {action}
      </div>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-tinta-2">{empty}</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {items.map((c) => (
            <CampoRow key={c.id} campo={c} now={now} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function HomeScreen({ now }: { now?: Date }) {
  const t = useTranslations('home');
  const tc = useTranslations('common');
  const [items, setItems] = useState<MiCampo[] | null>(null);
  const [error, setError] = useState(false);
  const [clock] = useState(() => now ?? new Date());

  const load = useCallback(async () => {
    setError(false);
    try {
      const res = await api<{ items: MiCampo[] }>('/me/campos');
      setItems(res.items);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const propios = items?.filter((c) => c.role === 'responsable') ?? [];
  const conAcceso = items?.filter((c) => c.role !== 'responsable') ?? [];

  return (
    <main className="mx-auto max-w-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl">{t('title')}</h1>
        <div className="flex flex-wrap gap-2">
          <Link
            href={paths.recorrido()}
            data-testid="planificar-recorrido"
            className="inline-flex min-h-12 items-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 font-semibold"
          >
            {t('recorrido.cta')}
          </Link>
          <Link
            href={paths.buscar()}
            className="inline-flex min-h-12 items-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 font-semibold"
          >
            {t('search.cta')}
          </Link>
        </div>
      </div>
      {error && (
        <div role="alert" className="mt-4 rounded border border-peligro p-3 text-sm">
          <p>{t('error')}</p>
          <button type="button" className="mt-2 underline" onClick={() => void load()}>
            {tc('retry')}
          </button>
        </div>
      )}
      {!error && items === null && <p className="mt-4 text-sm">{tc('loading')}</p>}
      {items && propios.length === 0 && conAcceso.length === 0 && (
        <Link
          href="/campos/nuevo"
          data-testid="crear-primer-campo"
          className="mt-6 flex min-h-16 items-center justify-center rounded bg-cultivo px-4 text-lg font-bold text-white"
        >
          {t('misCampos.createPrimary')}
        </Link>
      )}
      {items && (
        <>
          <Section
            testId="mis-campos"
            title={t('misCampos.title')}
            items={propios}
            empty={t('misCampos.empty')}
            now={clock}
            action={
              <Link
                href="/campos/nuevo"
                className="inline-flex min-h-11 items-center font-semibold text-cultivo underline"
              >
                {t('misCampos.create')}
              </Link>
            }
          />
          <Section
            testId="campos-con-acceso"
            title={t('conAcceso.title')}
            items={conAcceso}
            empty={t('conAcceso.empty')}
            now={clock}
          />
        </>
      )}
    </main>
  );
}
