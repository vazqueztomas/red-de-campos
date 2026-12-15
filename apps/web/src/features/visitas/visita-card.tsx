'use client';

import type { Visita } from '@campos/shared/visitas';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { formatDateTime } from '@/features/accesos/dates';

/** Una visita ya enviada: fecha, autor, lote, nota, fotos y si tiene ubicación. */
export function VisitaCard({
  visita,
  mostrarAutor,
  acciones,
}: {
  visita: Visita;
  mostrarAutor?: boolean;
  acciones?: ReactNode;
}) {
  const t = useTranslations('visitas');
  return (
    <li className="rounded border-[1.5px] bg-superficie p-3 text-sm" data-testid="visita">
      <p className="font-semibold">
        {formatDateTime(visita.visitadaAt)}
        {visita.loteNombre ? ` · ${visita.loteNombre}` : ''}
      </p>
      {(visita.campoNombre || mostrarAutor) && (
        <p className="text-tinta-2">
          {[
            visita.campoNombre,
            mostrarAutor ? t('item.autor', { nombre: visita.authorNombre }) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      {visita.nota && <p className="mt-1 whitespace-pre-wrap">{visita.nota}</p>}
      {visita.fotos.length > 0 && (
        <ul className="mt-2 grid grid-cols-3 gap-2">
          {visita.fotos.map((foto) => (
            <li key={foto.key}>
              {/* biome-ignore lint/performance/noImgElement: URL firmada que vence */}
              <img
                src={foto.url}
                alt=""
                loading="lazy"
                className="aspect-square w-full rounded object-cover"
              />
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-xs text-tinta-2">
        {visita.fotos.length > 0 ? `${t('item.fotos', { n: visita.fotos.length })} · ` : ''}
        {visita.ubicacion ? t('item.conUbicacion') : ''}
      </p>
      {acciones}
    </li>
  );
}
