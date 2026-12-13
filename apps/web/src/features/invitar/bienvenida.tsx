'use client';

import type { MemberRole } from '@campos/shared/members';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

/**
 * Primer uso guiado: aparece en la ficha cuando la persona acaba de entrar con un link
 * (`?bienvenida=1`). Tres pasos cortos según lo que puede hacer, y un botón para cerrarlo.
 */
export function Bienvenida({ campoName, role }: { campoName: string; role: MemberRole }) {
  const t = useTranslations('invitar.bienvenida');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(new URLSearchParams(window.location.search).get('bienvenida') === '1');
  }, []);

  if (!open) return null;
  const pasos = t.raw(`pasos.${role}`) as string[];
  const close = () => {
    setOpen(false);
    const url = new URL(window.location.href);
    url.searchParams.delete('bienvenida');
    window.history.replaceState(null, '', url.pathname + url.search);
  };
  return (
    <section
      className="flex flex-col gap-3 rounded border-2 border-cultivo bg-cultivo-suave p-4"
      data-testid="bienvenida"
      aria-labelledby="bienvenida-title"
    >
      <h2 id="bienvenida-title" className="text-xl font-semibold">
        {t('title', { campo: campoName })}
      </h2>
      <p className="text-lg">{t('intro')}</p>
      <ol className="flex flex-col gap-2">
        {pasos.map((p, i) => (
          <li key={p} className="flex items-start gap-3 text-lg">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-cultivo font-semibold text-white">
              {i + 1}
            </span>
            <span>{p}</span>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={close}
        className="inline-flex min-h-14 items-center justify-center rounded bg-cultivo px-5 py-3 text-lg font-semibold text-white"
      >
        {t('ok')}
      </button>
    </section>
  );
}
