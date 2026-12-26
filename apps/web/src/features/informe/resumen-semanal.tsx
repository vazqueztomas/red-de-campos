'use client';

import type { ResumenSemanalListDto, SemanaResumenDto } from '@campos/shared/resumen-semanal';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { btnSecondary } from '@/features/campo-form/ui';
import { API_BASE } from '@/lib/config';

const corta = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
const headers = { 'X-Requested-With': 'campos' };

/** Baja el PDF de una semana. Devuelve el archivo para poder compartirlo. */
async function bajar(campoId: string, semana: string): Promise<File> {
  const res = await fetch(`${API_BASE}/campos/${campoId}/resumen-semanal?semana=${semana}`, {
    credentials: 'include',
    headers,
  });
  if (!res.ok) throw new Error(String(res.status));
  const blob = await res.blob();
  const m = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '');
  return new File([blob], m?.[1] ?? `resumen-semanal-${semana}.pdf`, { type: 'application/pdf' });
}

function guardar(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function ResumenSemanal({ campoId }: { campoId: string }) {
  const t = useTranslations('informe.semanal');
  const [semanas, setSemanas] = useState<SemanaResumenDto[] | null>(null);
  const [fallo, setFallo] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    fetch(`${API_BASE}/campos/${campoId}/resumen-semanal/semanas`, {
      credentials: 'include',
      headers,
    })
      .then((r) => (r.ok ? (r.json() as Promise<ResumenSemanalListDto>) : Promise.reject()))
      .then((d) => vivo && setSemanas(d.semanas))
      .catch(() => vivo && setFallo(true));
    return () => {
      vivo = false;
    };
  }, [campoId]);

  async function accion(semana: string, compartir: boolean) {
    setError(null);
    setBusy(semana);
    try {
      const file = await bajar(campoId, semana);
      if (compartir && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: file.name });
        } catch {
          // La persona cerró el menú de compartir: no es un error.
        }
      } else guardar(file);
    } catch {
      setError(t('error'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="space-y-3 rounded border border-linea p-4" data-testid="resumen-semanal">
      <h2 className="text-lg font-semibold">{t('titulo')}</h2>
      <p className="text-sm text-tinta-2">{t('intro')}</p>
      {fallo && (
        <p role="alert" className="text-peligro">
          {t('errorLista')}
        </p>
      )}
      {semanas === null && !fallo && <p role="status">{t('cargando')}</p>}
      {error && (
        <p role="alert" className="text-peligro">
          {error}
        </p>
      )}
      <ul className="space-y-2">
        {semanas?.map((s) => (
          <li key={s.desde} className="space-y-1 rounded border border-linea p-3">
            <p className="font-semibold">
              {t('semanaDel', { desde: corta(s.desde), hasta: corta(s.hasta) })}
              {!s.completa && <span className="font-normal text-tinta-2"> · {t('enCurso')}</span>}
            </p>
            <p className="text-sm text-tinta-2">
              {t('datos', { mm: s.mm, novedades: s.novedades })}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={btnSecondary}
                disabled={busy !== null}
                onClick={() => accion(s.desde, false)}
                data-testid={`semana-pdf-${s.desde}`}
              >
                {busy === s.desde ? t('preparando') : t('pdf')}
              </button>
              <button
                type="button"
                className={btnSecondary}
                disabled={busy !== null}
                onClick={() => accion(s.desde, true)}
                data-testid={`semana-compartir-${s.desde}`}
              >
                {t('compartir')}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
