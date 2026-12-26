'use client';

import type { Ficha } from '@campos/shared/ficha';
import type { Novedad, NovedadesPage } from '@campos/shared/novedades';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ContactoBotones } from '@/features/contacto/contacto-botones';
import { api } from '@/lib/api';
import { paths } from '@/lib/routes';
import { CampoMapaLazy } from './campo-mapa-lazy';
import { LluviaChart } from './lluvia-chart';
import { SueloBuscador } from './suelo-buscador';

const fmtFecha = (f: string) =>
  new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${f.slice(0, 10)}T00:00:00Z`),
  );
const num = (v: number | null | undefined) => (v == null ? '—' : String(v));

const th = 'px-2 py-1 text-left font-medium';
const btnPrincipal =
  'inline-flex min-h-12 items-center justify-center rounded bg-cultivo px-4 py-2 font-semibold text-white';
const btnSecundario =
  'inline-flex min-h-12 items-center justify-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 py-2 font-semibold text-sm';
const td = 'px-2 py-1';

export function ResumenTab({
  ficha,
  puedeDividir = false,
  onIr,
}: {
  ficha: Ficha;
  /** Pasa a otra sección de la ficha (tarjeta de lluvia y filas de lotes/novedades). */
  onIr?: (tab: 'lluvias' | 'lotes' | 'novedades') => void;
  /** Responsable de un campo en modo simple: se le ofrece pasar a lotes. */
  puedeDividir?: boolean;
}) {
  const t = useTranslations('campo.completa.resumen');
  const { campo, acumulados } = ficha;
  const zona = [campo.area2?.name, campo.area1?.name].filter(Boolean).join(', ');
  const total = acumulados.actual.reduce((a, s) => a + s.total.mmTotal, 0);
  return (
    <div className="space-y-4" data-testid="tab-resumen">
      <button
        type="button"
        onClick={() => onIr?.('lluvias')}
        className="block w-full rounded border-[1.5px] border-lluvia/40 bg-lluvia/10 p-4 text-left"
        data-testid="resumen-lluvia"
      >
        <span className="block text-sm font-semibold">
          {t('lluviaCampana', { campana: acumulados.campanaActual })}
        </span>
        <span className="block font-semibold text-4xl text-lluvia">{Math.round(total)} mm</span>
        <span className="block text-sm text-tinta-2">{t('lluviaDetalle')}</span>
      </button>
      {campo.contactoTelefono && (
        <section className="space-y-1">
          <h2 className="text-sm text-tinta-2">{t('contacto')}</h2>
          <ContactoBotones
            nombre={campo.contactoNombre}
            telefono={campo.contactoTelefono}
            countryCode={campo.countryCode}
            campoNombre={campo.name}
          />
        </section>
      )}
      <CampoMapaLazy
        nombre={campo.name}
        location={campo.location}
        lotes={lotesVisibles(ficha)}
        className="h-56 w-full rounded"
      />
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <Dato label={t('ubicacion')} value={[campo.localidad, zona].filter(Boolean).join(' · ')} />
        <Dato label={t('superficie')} value={`${campo.superficieHa} ha`} />
        {campo.comoLlegar && <Dato label={t('comoLlegar')} value={campo.comoLlegar} />}
        <div className="col-span-2">
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${campo.location.lat},${campo.location.lng}`}
            target="_blank"
            rel="noopener noreferrer"
            className={btnSecundario}
          >
            {t('abrirMapa')}
          </a>
        </div>
        {campo.contactoNombre && !campo.contactoTelefono && (
          <Dato label={t('contacto')} value={campo.contactoNombre} />
        )}
      </dl>
      <div className="overflow-hidden rounded border-[1.5px] bg-superficie">
        <FilaIr
          label={t('lotes')}
          value={String(lotesVisibles(ficha).length)}
          onClick={campo.modoLotes && onIr ? () => onIr('lotes') : undefined}
          borde
        />
        <FilaIr
          label={t('novedades')}
          value={String(ficha.ultimasNovedades.length)}
          onClick={onIr ? () => onIr('novedades') : undefined}
        />
      </div>
      {puedeDividir && (
        <section className="space-y-2 rounded border-[1.5px] bg-superficie p-3 text-sm">
          <p>{t('dividirAyuda')}</p>
          <Link href={paths.loteNuevo(campo.id)} className={btnSecundario}>
            {t('dividir')}
          </Link>
        </section>
      )}
    </div>
  );
}

function FilaIr({
  label,
  value,
  onClick,
  borde = false,
}: {
  label: string;
  value: string;
  onClick?: () => void;
  borde?: boolean;
}) {
  if (!onClick) {
    return (
      <div
        className={`flex min-h-14 w-full items-center justify-between px-4 ${borde ? 'border-b' : ''}`}
      >
        <span className="font-semibold">{label}</span>
        <span className="font-semibold">{value}</span>
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-14 w-full items-center justify-between px-4 text-left ${borde ? 'border-b' : ''}`}
    >
      <span className="font-semibold">{label}</span>
      <span className="font-semibold">{value} ›</span>
    </button>
  );
}

function Dato({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-tinta-2">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/**
 * Con lotes reales cargados, el lote por defecto ("General") sin cultivo ni análisis ya no aporta
 * nada y su cuadrado grande tapa a los demás: se oculta. Si tiene datos, se muestra.
 */
export function lotesVisibles(ficha: Ficha) {
  const conAnalisis = new Set(ficha.ultimoAnalisisPorLote.map((a) => a.loteId));
  const hayReales = ficha.lotes.some((l) => !l.isDefault);
  return ficha.lotes.filter(
    (l) => !(hayReales && l.isDefault && l.cultivosActuales.length === 0 && !conAnalisis.has(l.id)),
  );
}

export function LluviasTab({ ficha, puedeEscribir }: { ficha: Ficha; puedeEscribir: boolean }) {
  const t = useTranslations('campo.completa.lluvias');
  const [cual, setCual] = useState<'actual' | 'anterior'>('actual');
  const { acumulados } = ficha;
  const series = acumulados[cual];
  const nombresPluvio = Object.fromEntries((ficha.pluviometros ?? []).map((p) => [p.id, p.name]));
  const campana = cual === 'actual' ? acumulados.campanaActual : acumulados.campanaAnterior;
  return (
    <div className="space-y-4" data-testid="tab-lluvias">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm">
          {t('campana')}
          <select
            value={cual}
            onChange={(e) => setCual(e.target.value as 'actual' | 'anterior')}
            className="min-h-12 rounded border-[1.5px] border-linea-fuerte bg-superficie px-3 py-2"
          >
            <option value="actual">{t('actual', { campana: acumulados.campanaActual })}</option>
            <option value="anterior">
              {t('anterior', { campana: acumulados.campanaAnterior })}
            </option>
          </select>
        </label>
        {puedeEscribir && (
          <div className="flex flex-wrap gap-2">
            <Link href={paths.lluviaNueva(ficha.campo.id)} className={btnPrincipal}>
              {t('cargar')}
            </Link>
            <Link href={paths.pluviometros(ficha.campo.id)} className={btnSecundario}>
              {t('pluviometros')}
            </Link>
          </div>
        )}
      </div>
      <LluviaChart series={series} campana={campana} nombresPluviometros={nombresPluvio} />
      <h3 className="font-medium">{t('ultimas')}</h3>
      {ficha.ultimasLluvias.length === 0 ? (
        <p className="text-sm text-tinta-2">{t('vacio')}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className={th}>{t('fecha')}</th>
              <th className={th}>{t('mm')}</th>
              <th className={th}>{t('pluviometro')}</th>
              <th className={th}>{t('nota')}</th>
            </tr>
          </thead>
          <tbody>
            {ficha.ultimasLluvias.map((l) => (
              <tr key={l.id} className="border-t">
                <td className={td}>{fmtFecha(l.fecha)}</td>
                <td className={td}>{l.mm}</td>
                <td className={td}>
                  {l.pluviometroId ? (nombresPluvio[l.pluviometroId] ?? '') : t('serieCampo')}
                </td>
                <td className={td}>{l.nota ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function LotesTab({ ficha, puedeEscribir }: { ficha: Ficha; puedeEscribir: boolean }) {
  const t = useTranslations('campo.completa.lotes');
  const { campo } = ficha;
  const lotes = lotesVisibles(ficha);
  return (
    <div className="space-y-3" data-testid="tab-lotes">
      {puedeEscribir && (
        <Link href={paths.loteNuevo(campo.id)} className={btnPrincipal}>
          {t('agregar')}
        </Link>
      )}
      <CampoMapaLazy nombre={campo.name} location={campo.location} lotes={lotes} />
      {lotes.length === 0 ? (
        <p className="text-sm text-tinta-2">{t('vacio')}</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {lotes.map((l) => (
            <li key={l.id} className="rounded border-[1.5px] bg-superficie p-2">
              <Link
                href={paths.loteFicha(campo.id, l.id)}
                className="min-h-12 font-medium text-cultivo underline"
              >
                {l.codigo ? `${l.codigo} · ` : ''}
                {l.name}
              </Link>
              {l.superficieHa != null && <span> · {l.superficieHa} ha</span>}
              <span className="block text-tinta-2">
                {l.cultivosActuales.length > 0
                  ? t('cultivoActual', {
                      cultivo: l.cultivosActuales.map((c) => c.cultivo).join(' / '),
                    })
                  : t('sinCultivo')}
              </span>
              {puedeEscribir && (
                <Link
                  href={paths.cultivoNuevo(campo.id, l.id)}
                  className="mt-1 inline-flex min-h-12 items-center font-semibold text-cultivo underline"
                  aria-label={t('cargarCultivoEn', { lote: l.name })}
                >
                  {t('cargarCultivo')}
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SueloTab({
  ficha,
  mostrarLote,
  puedeEscribir,
}: {
  ficha: Ficha;
  mostrarLote: boolean;
  puedeEscribir: boolean;
}) {
  const t = useTranslations('campo.completa.suelo');
  const nombres = new Map(ficha.lotes.map((l) => [l.id, l.name]));
  const rows = ficha.ultimoAnalisisPorLote;
  return (
    <div className="space-y-3" data-testid="tab-suelo">
      {puedeEscribir && (
        <Link href={paths.sueloNuevo(ficha.campo.id)} className={btnPrincipal}>
          {t('cargar')}
        </Link>
      )}
      {mostrarLote && ficha.lotes.length > 0 && (
        <SueloBuscador campoId={ficha.campo.id} lotes={ficha.lotes} />
      )}
      {rows.length === 0 ? (
        <p className="text-sm text-tinta-2">{t('vacio')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                {mostrarLote && <th className={th}>{t('lote')}</th>}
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
                  {mostrarLote && <td className={td}>{nombres.get(a.loteId) ?? '—'}</td>}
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
    </div>
  );
}

export function NovedadesTab({ ficha, mostrarLote }: { ficha: Ficha; mostrarLote: boolean }) {
  const t = useTranslations('campo.completa.novedades');
  const tv = useTranslations('visitas');
  const campoId = ficha.campo.id;
  const [items, setItems] = useState<Novedad[]>(ficha.ultimasNovedades);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  // `undefined`: todavía no se pidió ninguna página; `null`: no hay más.
  const hayMas = cursor !== null && (cursor !== undefined || items.length >= 20);
  const nombres = new Map(ficha.lotes.map((l) => [l.id, l.name]));

  async function cargarMas() {
    setBusy(true);
    setError(false);
    try {
      let cur = cursor ?? undefined;
      const known = new Set(items.map((n) => n.id));
      const acc = [...items];
      // Sin cursor la API devuelve la primera página (ya mostrada): se avanza hasta ver algo nuevo.
      for (let i = 0; i < 5; i++) {
        const page = await api<NovedadesPage>(`/campos/${campoId}/novedades`, {
          query: { cursor: cur },
        });
        let nuevos = 0;
        for (const n of page.novedades) {
          if (!known.has(n.id)) {
            known.add(n.id);
            acc.push(n);
            nuevos++;
          }
        }
        cur = page.nextCursor ?? undefined;
        setCursor(page.nextCursor);
        if (nuevos > 0 || !page.nextCursor) break;
      }
      setItems(acc);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3" data-testid="tab-novedades">
      <div className="flex flex-wrap gap-2">
        <Link href={paths.novedadNueva(campoId)} className={btnPrincipal}>
          {t('nueva')}
        </Link>
        <Link
          href={paths.visitaNueva(campoId)}
          className={btnPrincipal}
          data-testid="registrar-visita"
        >
          {tv('cta')}
        </Link>
        {ficha.role !== 'lector' && (
          <Link
            href={paths.visitasCampo(campoId)}
            className={btnPrincipal}
            data-testid="ver-bitacora"
          >
            {tv('ctaBitacora')}
          </Link>
        )}
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-tinta-2">{t('vacio')}</p>
      ) : (
        <ul className="space-y-3">
          {items.map((n) => (
            <li
              key={n.id}
              className="rounded border-[1.5px] bg-superficie p-3 text-sm"
              data-testid="novedad"
            >
              <p className="text-xs text-tinta-2">
                {fmtFecha(n.fecha)} · {n.authorNombre}
                {mostrarLote && n.loteId && nombres.get(n.loteId)
                  ? ` · ${nombres.get(n.loteId)}`
                  : ''}
              </p>
              <p className="whitespace-pre-wrap">{n.texto}</p>
              {n.fotos.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {n.fotos.map((f) => (
                    <FotoNovedad
                      key={f.key}
                      url={f.url}
                      alt={t('foto', { autor: n.authorNombre })}
                      fallback={t('fotoNoDisponible')}
                    />
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-sm text-peligro">
          {t('errorMas')}
        </p>
      )}
      {hayMas && (
        <button
          type="button"
          onClick={cargarMas}
          disabled={busy}
          className="inline-flex min-h-12 items-center justify-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 py-2 font-semibold text-sm disabled:opacity-60"
        >
          {busy ? t('cargando') : t('verMas')}
        </button>
      )}
    </div>
  );
}

/**
 * Foto con URL firmada (vence a los 10 min): si no carga (offline, URL vencida) se muestra un
 * placeholder en vez de una imagen rota, sin afectar al resto de la ficha.
 */
function FotoNovedad({ url, alt, fallback }: { url: string; alt: string; fallback: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span
        role="img"
        aria-label={fallback}
        data-testid="foto-no-disponible"
        className="flex h-24 w-24 items-center justify-center rounded bg-black/5 p-1 text-center text-xs text-tinta-2"
      >
        {fallback}
      </span>
    );
  }
  return (
    // biome-ignore lint/performance/noImgElement: URLs firmadas externas
    <img
      src={url}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-24 w-24 rounded object-cover"
    />
  );
}
