'use client';

import type { FichaLote } from '@campos/shared/ficha';
import type { AnalisisOut } from '@campos/shared/suelo';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { paths } from '@/lib/routes';

const fmtFecha = (f: string) =>
  new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${f.slice(0, 10)}T00:00:00Z`),
  );
const num = (v: number | null | undefined) => (v == null ? '—' : String(v));
const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

/** Lotes cuyo nombre o código contienen el texto (sin tildes ni mayúsculas). */
export function filtrarLotes(lotes: FichaLote[], texto: string): FichaLote[] {
  const q = norm(texto);
  if (!q) return [];
  return lotes.filter((l) => norm(`${l.name} ${l.codigo ?? ''}`).includes(q));
}

const th = 'px-2 py-1 text-left font-medium';
const td = 'px-2 py-1';

/**
 * Buscador de análisis de suelo por lote: escribe el nombre o código y aparece todo el historial
 * de análisis de ese lote, sin pasar por labores ni por la ficha del lote.
 */
export function SueloBuscador({ campoId, lotes }: { campoId: string; lotes: FichaLote[] }) {
  const t = useTranslations('campo.completa.suelo');
  const [texto, setTexto] = useState('');
  const [analisis, setAnalisis] = useState<AnalisisOut[] | null>(null);
  const [error, setError] = useState(false);
  const buscando = texto.trim() !== '';

  useEffect(() => {
    if (!buscando || analisis) return;
    let vivo = true;
    setError(false);
    api<{ analisis: AnalisisOut[] }>(`/campos/${campoId}/analisis-suelo`)
      .then((r) => vivo && setAnalisis(r.analisis))
      .catch(() => vivo && setError(true));
    return () => {
      vivo = false;
    };
  }, [buscando, analisis, campoId]);

  const encontrados = filtrarLotes(lotes, texto);

  return (
    <section className="space-y-3" data-testid="suelo-buscador">
      <label className="block space-y-1">
        <span className="text-sm text-tinta-2">{t('buscarLabel')}</span>
        <input
          type="search"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder={t('buscarPlaceholder')}
          className="min-h-12 w-full rounded border-[1.5px] border-linea-fuerte bg-superficie px-3"
        />
      </label>
      {buscando && error && <p className="text-sm text-red-700">{t('buscarError')}</p>}
      {buscando && !error && !analisis && <p className="text-sm text-tinta-2">{t('buscando')}</p>}
      {buscando && analisis && encontrados.length === 0 && (
        <p className="text-sm text-tinta-2">{t('buscarSinLotes')}</p>
      )}
      {buscando &&
        analisis &&
        encontrados.map((l) => {
          const rows = analisis.filter((a) => a.loteId === l.id);
          return (
            <article key={l.id} className="space-y-2 rounded border p-3" data-testid="suelo-lote">
              <h3 className="font-semibold">
                <Link href={paths.loteFicha(campoId, l.id)} className="underline">
                  {l.name}
                </Link>
                {l.codigo && <span className="ml-2 text-sm text-tinta-2">{l.codigo}</span>}
              </h3>
              {rows.length === 0 ? (
                <p className="text-sm text-tinta-2">{t('loteSinAnalisis')}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr>
                        <th className={th}>{t('fecha')}</th>
                        <th className={th}>pH</th>
                        <th className={th}>{t('mo')}</th>
                        <th className={th}>{t('p')}</th>
                        <th className={th}>{t('nitratos')}</th>
                        <th className={th}>{t('pdf')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((a) => (
                        <tr key={a.id} className="border-t">
                          <td className={td}>{fmtFecha(a.fecha)}</td>
                          <td className={td}>{num(a.ph)}</td>
                          <td className={td}>{num(a.moPct)}</td>
                          <td className={td}>{num(a.pPpm)}</td>
                          <td className={td}>{num(a.nNitratosPpm)}</td>
                          <td className={td}>
                            {a.pdfUrl ? (
                              <a
                                href={a.pdfUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="underline"
                              >
                                {t('verPdf')}
                              </a>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          );
        })}
    </section>
  );
}
