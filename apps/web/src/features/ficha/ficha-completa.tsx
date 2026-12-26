'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { vencePronto } from '@/features/acceso/api';
import { SolicitarModal } from '@/features/acceso/solicitar-modal';
import { ClimaTab } from '@/features/clima/clima-tab';
import { CompararTab } from '@/features/comparar/comparar-tab';
import { Bienvenida } from '@/features/invitar/bienvenida';
import { LaboresTab } from '@/features/labores/labores-tab';
import { StockTab } from '@/features/stock/stock-tab';
import { SueloReferenciaBloque } from '@/features/suelo-referencia/suelo-referencia';
import { paths } from '@/lib/routes';
import { OfflineBanner } from './offline-banner';
import { LluviasTab, LotesTab, NovedadesTab, ResumenTab, SueloTab } from './tabs';
import { useFicha } from './use-ficha';

type TabId =
  | 'resumen'
  | 'lluvias'
  | 'clima'
  | 'comparar'
  | 'labores'
  | 'stock'
  | 'lotes'
  | 'suelo'
  | 'novedades';

const DAY = 24 * 3600 * 1000;

export function diasRestantes(expiresAt: string, now = Date.now()): number {
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / DAY));
}

export function FichaCompleta({ campoId }: { campoId: string }) {
  const t = useTranslations('campo.completa');
  const { ficha, status, error, fromCache, savedAt } = useFicha(campoId);
  const [tab, setTab] = useState<TabId>('resumen');
  const [modal, setModal] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  if (status === 'loading') {
    return (
      <p className="p-6" role="status">
        {t('cargando')}
      </p>
    );
  }
  if (status === 'error' || !ficha) {
    const msg =
      error?.status === 404
        ? t('noEncontrado')
        : error?.status === 403
          ? t('sinAcceso')
          : t('error');
    return (
      <main className="space-y-3 p-6" data-testid="ficha-completa-error">
        <p role="alert">{msg}</p>
        {error?.status === 403 && (
          <Link href={paths.campo(campoId)} className="underline">
            {t('verPublica')}
          </Link>
        )}
      </main>
    );
  }

  const { campo, role, expiresAt } = ficha;
  const simple = !campo.modoLotes;
  const puedeEscribir = role === 'responsable' || role === 'editor';
  const tabs: TabId[] = [
    'resumen',
    'lluvias',
    'clima',
    'comparar',
    'labores',
    'stock',
    ...(simple ? [] : ['lotes' as const]),
    'suelo',
    'novedades',
  ];
  const active: TabId = tabs.includes(tab) ? tab : 'resumen';
  const dias = expiresAt ? diasRestantes(expiresAt) : null;

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 p-4" data-testid="ficha-completa">
      {fromCache && <OfflineBanner savedAt={savedAt} />}
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{campo.name}</h1>
        <p className="text-sm text-tinta-2">
          <span data-testid="rol">{t(`rol.${role}`)}</span>
          {dias !== null && <span data-testid="vencimiento"> · {t('vence', { dias })}</span>}
          {dias === null && <span> · {t('sinVencimiento')}</span>}
        </p>
        <div className="pt-1">
          <Link
            href={paths.climaZona(campoId)}
            className="inline-flex min-h-12 items-center justify-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 py-2 font-semibold text-sm"
            data-testid="ver-pronostico"
          >
            {t('verPronostico')}
          </Link>
        </div>
        {role === 'responsable' && (
          <div className="flex flex-wrap gap-2 pt-1">
            <Link
              href={`${paths.campoAccesos(campoId)}?invitar=1`}
              className="inline-flex min-h-12 items-center justify-center rounded bg-cultivo px-4 py-2 font-semibold text-sm text-white"
              data-testid="invitar"
            >
              {t('invitar')}
            </Link>
            <Link
              href={paths.campoEditar(campoId)}
              className="inline-flex min-h-12 items-center justify-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 py-2 font-semibold text-sm"
            >
              {t('editar')}
            </Link>
            <Link
              href={paths.campoAccesos(campoId)}
              className="inline-flex min-h-12 items-center justify-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 py-2 font-semibold text-sm"
            >
              {t('accesos')}
            </Link>
            <Link
              href={paths.campoInforme(campoId)}
              className="inline-flex min-h-12 items-center justify-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 py-2 font-semibold text-sm"
              data-testid="informe"
            >
              {t('informe')}
            </Link>
          </div>
        )}
      </header>

      <Bienvenida campoName={campo.name} role={role} />

      {expiresAt && vencePronto(expiresAt) && (
        <section className="rounded border border-aviso-borde bg-aviso p-3 text-sm text-tinta">
          <p>{t('venceAviso', { dias: dias ?? 0 })}</p>
          <button
            type="button"
            onClick={() => setModal(true)}
            className="mt-2 inline-flex min-h-12 items-center justify-center rounded bg-cultivo px-4 py-2 font-semibold text-white"
          >
            {t('pedirExtension')}
          </button>
        </section>
      )}
      {notice && (
        <p role="status" className="text-sm text-cultivo">
          {notice}
        </p>
      )}

      <div role="tablist" aria-label={t('pestanas')} className="flex flex-wrap gap-x-1 border-b">
        {tabs.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={active === id}
            aria-controls={`panel-${id}`}
            onClick={() => setTab(id)}
            className={`min-h-14 px-3 py-2 text-sm ${active === id ? 'border-b-2 border-cultivo font-medium' : 'text-tinta-2'}`}
          >
            {t(`tabs.${id}`)}
          </button>
        ))}
      </div>

      <section role="tabpanel" id={`panel-${active}`} aria-labelledby={`tab-${active}`}>
        {active === 'resumen' && (
          <ResumenTab ficha={ficha} puedeDividir={simple && role === 'responsable'} />
        )}
        {active === 'lluvias' && <LluviasTab ficha={ficha} puedeEscribir={puedeEscribir} />}
        {active === 'clima' && <ClimaTab campoId={campoId} />}
        {active === 'comparar' && <CompararTab campoId={campoId} />}
        {active === 'labores' && (
          <LaboresTab
            campoId={campoId}
            lotes={ficha.lotes.map((l) => ({ id: l.id, name: l.name }))}
            puedeEscribir={puedeEscribir}
          />
        )}
        {active === 'stock' && (
          <StockTab
            campoId={campoId}
            lotes={ficha.lotes.map((l) => ({ id: l.id, name: l.name }))}
            puedeEscribir={puedeEscribir}
          />
        )}
        {active === 'lotes' && <LotesTab ficha={ficha} puedeEscribir={puedeEscribir} />}
        {active === 'suelo' && (
          <div className="space-y-6">
            <SueloReferenciaBloque campoId={campoId} />
            <SueloTab ficha={ficha} mostrarLote={!simple} puedeEscribir={puedeEscribir} />
          </div>
        )}
        {active === 'novedades' && <NovedadesTab ficha={ficha} mostrarLote={!simple} />}
      </section>

      {modal && (
        <SolicitarModal
          campoId={campoId}
          campoName={campo.name}
          extension
          onClose={() => setModal(false)}
          onCreated={() => {
            setModal(false);
            setNotice(t('extensionEnviada'));
          }}
        />
      )}
    </main>
  );
}
