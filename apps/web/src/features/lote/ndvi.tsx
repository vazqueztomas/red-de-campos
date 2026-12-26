'use client';

import { type NdviOut, type NdviPunto, nivelNdvi } from '@campos/shared/ndvi';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { MapaIndiceVerde } from './ndvi-mapa';

const REINTENTOS = 8;
const ESPERA_MS = 6000;

const fmtFecha = (f: string) =>
  new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${f}T00:00:00Z`),
  );
const fmtNdvi = (n: number) => n.toFixed(2).replace('.', ',');

/** Línea del NDVI en el tiempo (eje 0 a 1), sin librerías: cada punto es una imagen limpia. */
export function GraficoNdvi({ serie }: { serie: NdviPunto[] }) {
  const W = 320;
  const H = 120;
  const pad = { l: 26, r: 8, t: 8, b: 20 };
  const t0 = new Date(`${serie[0]!.fecha}T00:00:00Z`).getTime();
  const t1 = new Date(`${serie[serie.length - 1]!.fecha}T00:00:00Z`).getTime();
  const x = (f: string) =>
    serie.length === 1 || t1 === t0
      ? (pad.l + W - pad.r) / 2
      : pad.l + ((new Date(`${f}T00:00:00Z`).getTime() - t0) / (t1 - t0)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - Math.max(0, Math.min(1, v))) * (H - pad.t - pad.b);
  const camino = serie.map(
    (p, i) => `${i ? 'L' : 'M'}${x(p.fecha).toFixed(1)},${y(p.ndvi).toFixed(1)}`,
  );
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full max-w-md text-cultivo"
      role="img"
      aria-label="NDVI"
      data-testid="ndvi-grafico"
    >
      {[0, 0.5, 1].map((v) => (
        <g key={v}>
          <line
            x1={pad.l}
            x2={W - pad.r}
            y1={y(v)}
            y2={y(v)}
            stroke="currentColor"
            opacity={0.15}
          />
          <text
            x={pad.l - 4}
            y={y(v) + 3}
            textAnchor="end"
            fontSize="9"
            fill="currentColor"
            opacity={0.7}
          >
            {fmtNdvi(v)}
          </text>
        </g>
      ))}
      {serie.length > 1 && (
        <path d={camino.join(' ')} fill="none" stroke="currentColor" strokeWidth={2} />
      )}
      {serie.map((p) => (
        <circle key={p.fecha} cx={x(p.fecha)} cy={y(p.ndvi)} r={3} fill="currentColor" />
      ))}
      <text x={pad.l} y={H - 5} fontSize="9" fill="currentColor" opacity={0.7}>
        {fmtFecha(serie[0]!.fecha)}
      </text>
      {serie.length > 1 && (
        <text
          x={W - pad.r}
          y={H - 5}
          textAnchor="end"
          fontSize="9"
          fill="currentColor"
          opacity={0.7}
        >
          {fmtFecha(serie[serie.length - 1]!.fecha)}
        </text>
      )}
    </svg>
  );
}

export function IndiceVerde({ loteId }: { loteId: string }) {
  const t = useTranslations('lote.ficha.ndvi');
  const [data, setData] = useState<NdviOut | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let vivo = true;
    let intentos = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pedir = async () => {
      try {
        const r = await api<NdviOut>(`/lotes/${loteId}/ndvi`);
        if (!vivo) return;
        setData(r);
        setError(false);
        // La búsqueda de imágenes corre en el servidor: se vuelve a preguntar hasta que termine.
        if (r.actualizando && intentos++ < REINTENTOS) timer = setTimeout(pedir, ESPERA_MS);
      } catch {
        if (vivo) setError(true);
      }
    };
    void pedir();
    return () => {
      vivo = false;
      if (timer) clearTimeout(timer);
    };
  }, [loteId]);

  if (error) return null;
  if (!data) return null;
  if (data.estado === 'apagado') return null;

  const ultimo = data.serie[data.serie.length - 1];
  return (
    <section className="space-y-2" data-testid="ndvi">
      <h2 className="text-lg font-semibold">{t('titulo')}</h2>
      <p className="text-sm text-tinta-2">{t('explicacion')}</p>
      {data.estado === 'sin_poligono' && (
        <p className="text-sm" data-testid="ndvi-sin-poligono">
          {t('sinPoligono')}
        </p>
      )}
      {data.estado === 'sin_datos' && (
        <p className="text-sm" data-testid="ndvi-sin-datos">
          {data.actualizando ? t('buscando') : t('sinDatos')}
        </p>
      )}
      {data.estado === 'ok' && ultimo && (
        <>
          <p data-testid="ndvi-ultimo">
            <span className="text-2xl font-semibold">{fmtNdvi(ultimo.ndvi)}</span>{' '}
            <span className="font-medium">{t(`nivel.${nivelNdvi(ultimo.ndvi)}`)}</span>
            <span className="text-sm text-tinta-2">
              {' · '}
              {t('imagenDel', { fecha: fmtFecha(ultimo.fecha) })}
              {ultimo.validoPct < 100 && ` · ${t('limpio', { pct: Math.round(ultimo.validoPct) })}`}
            </span>
          </p>
          <MapaIndiceVerde loteId={loteId} />
          <GraficoNdvi serie={data.serie} />
          {data.actualizando && <p className="text-sm text-tinta-2">{t('buscando')}</p>}
        </>
      )}
      <p className="text-xs text-tinta-2">
        {t('fuente', { nombre: data.fuente.nombre, resolucion: data.fuente.resolucion })}
      </p>
    </section>
  );
}
