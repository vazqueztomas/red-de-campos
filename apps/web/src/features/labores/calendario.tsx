'use client';

import type { Labor } from '@campos/shared/labores';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import {
  hoyLocal,
  laboresPorDia,
  mesDeFecha,
  mesSiguiente,
  semanasDelMes,
  TIPO_COLOR,
} from './util';

const DIAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

/** Calendario mensual: un punto de color por labor y, al tocar un día, el detalle de ese día. */
export function Calendario({
  labores,
  inicial,
  onElegir,
}: {
  labores: Labor[];
  /** Fecha (AAAA-MM-DD) que decide el mes con el que abre. */
  inicial: string;
  onElegir: (fecha: string) => void;
}) {
  const t = useTranslations('labores');
  const [mes, setMes] = useState(() => mesDeFecha(inicial));
  const [dia, setDia] = useState<string | null>(null);
  const porDia = useMemo(() => laboresPorDia(labores), [labores]);
  const hoy = hoyLocal();
  const titulo = new Intl.DateTimeFormat('es-AR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(mes.y, mes.m - 1, 1)));
  const delDia = dia ? (porDia.get(dia) ?? []) : [];

  return (
    <div className="space-y-3" data-testid="labores-calendario">
      <div className="flex items-center justify-between">
        <button
          type="button"
          aria-label={t('calendario.anterior')}
          onClick={() => setMes(mesSiguiente(mes, -1))}
          className="min-h-12 min-w-12 rounded border-[1.5px] border-linea-fuerte"
        >
          ‹
        </button>
        <p className="font-semibold capitalize" aria-live="polite">
          {titulo}
        </p>
        <button
          type="button"
          aria-label={t('calendario.siguiente')}
          onClick={() => setMes(mesSiguiente(mes, 1))}
          className="min-h-12 min-w-12 rounded border-[1.5px] border-linea-fuerte"
        >
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-tinta-2">
        {DIAS.map((d, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: encabezados fijos
          <span key={i}>{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {semanasDelMes(mes.y, mes.m)
          .flat()
          .map((f, i) => {
            // biome-ignore lint/suspicious/noArrayIndexKey: relleno sin identidad propia
            if (!f) return <span key={`v${i}`} />;
            const ls = porDia.get(f) ?? [];
            return (
              <button
                key={f}
                type="button"
                onClick={() => {
                  setDia(f);
                  onElegir(f);
                }}
                aria-pressed={dia === f}
                aria-label={`${Number(f.slice(8))}${ls.length ? ` (${t('calendario.cantidad', { n: ls.length })})` : ''}`}
                data-testid="labores-dia"
                className={`flex min-h-14 flex-col items-center justify-start rounded border p-1 text-sm ${
                  dia === f ? 'border-cultivo bg-cultivo/10' : 'border-linea'
                } ${f === hoy ? 'font-bold underline' : ''}`}
              >
                <span>{Number(f.slice(8))}</span>
                <span className="mt-1 flex flex-wrap justify-center gap-0.5">
                  {ls.slice(0, 4).map((l) => (
                    <span
                      key={l.id}
                      className={`h-2 w-2 rounded-full ${TIPO_COLOR[l.tipo].punto} ${l.estado === 'planificada' ? 'opacity-50 ring-1 ring-tinta-2' : ''}`}
                    />
                  ))}
                </span>
              </button>
            );
          })}
      </div>
      {dia && (
        <p className="text-sm text-tinta-2" role="status">
          {delDia.length === 0
            ? t('calendario.sinLabores')
            : delDia.map((l) => `${t(`tipos.${l.tipo}`)} · ${l.loteNombre}`).join(' — ')}
        </p>
      )}
    </div>
  );
}
