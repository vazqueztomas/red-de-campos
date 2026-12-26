'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useState } from 'react';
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
  const [mas, setMas] = useState(false);
  const [gestion, setGestion] = useState(false);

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
  // Lo que se usa seguido va en la barra de abajo; el resto, en "Más".
  const principales: TabId[] = [
    'resumen',
    'lluvias',
    ...(simple ? [] : ['lotes' as const]),
    'labores',
  ];
  const secundarias: TabId[] = ['clima', 'comparar', 'stock', 'suelo', 'novedades'];
  const tabs: TabId[] = [...principales, ...secundarias];
  const active: TabId = tabs.includes(tab) ? tab : 'resumen';
  const dias = expiresAt ? diasRestantes(expiresAt) : null;
  const irA = (id: TabId) => {
    setTab(id);
    setMas(false);
    setGestion(false);
    if (typeof window !== 'undefined') window.scrollTo?.({ top: 0 });
  };
  const btnHoja =
    'flex min-h-14 w-full items-center justify-between border-b px-4 py-2 text-left font-semibold last:border-b-0';

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 p-4 pb-28" data-testid="ficha-completa">
      {fromCache && <OfflineBanner savedAt={savedAt} />}
      <header className="flex items-start gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className="text-2xl leading-tight">{campo.name}</h1>
          <p className="text-sm text-tinta-2">
            <span data-testid="rol">{t(`rol.${role}`)}</span>
            {dias !== null && <span data-testid="vencimiento"> · {t('vence', { dias })}</span>}
            {dias === null && <span> · {t('sinVencimiento')}</span>}
          </p>
        </div>
        <button
          type="button"
          aria-label={t('gestionar')}
          aria-haspopup="dialog"
          onClick={() => setGestion(true)}
          className="inline-flex size-12 shrink-0 items-center justify-center rounded border-[1.5px] border-linea-fuerte bg-superficie text-xl font-bold"
          data-testid="gestionar"
        >
          ⋯
        </button>
      </header>

      <Bienvenida campoName={campo.name} role={role} />

      {expiresAt && vencePronto(expiresAt) && (
        <section className="flex items-center gap-3 rounded border border-aviso-borde bg-aviso p-3 text-sm text-tinta">
          <p className="flex-1">{t('venceAviso', { dias: dias ?? 0 })}</p>
          <button
            type="button"
            onClick={() => setModal(true)}
            className="inline-flex min-h-12 items-center justify-center rounded bg-cultivo px-4 py-2 font-semibold text-white"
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

      <section role="tabpanel" id={`panel-${active}`} aria-labelledby={`tab-${active}`}>
        {active === 'resumen' && (
          <ResumenTab ficha={ficha} puedeDividir={simple && role === 'responsable'} onIr={irA} />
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

      <div
        role="tablist"
        aria-label={t('pestanas')}
        className="fixed inset-x-0 bottom-0 z-40 flex border-t-[1.5px] bg-superficie px-1 pb-2 pt-1"
      >
        {principales.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={active === id}
            aria-controls={`panel-${id}`}
            onClick={() => irA(id)}
            className={`min-h-14 flex-1 px-1 text-sm ${active === id ? 'font-semibold text-cultivo' : 'text-tinta-2'}`}
          >
            {t(`tabs.${id}`)}
          </button>
        ))}
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setMas(true)}
          className={`min-h-14 flex-1 px-1 text-sm ${secundarias.includes(active) ? 'font-semibold text-cultivo' : 'text-tinta-2'}`}
          data-testid="mas"
        >
          {secundarias.includes(active) ? t(`tabs.${active}`) : t('mas')}
        </button>
      </div>

      {mas && (
        <Hoja titulo={t('masTitulo')} cerrar={t('cerrar')} onClose={() => setMas(false)}>
          <div className="overflow-hidden rounded border-[1.5px] bg-superficie">
            {secundarias.map((id) => (
              <button key={id} type="button" onClick={() => irA(id)} className={btnHoja}>
                {t(`tabs.${id}`)}
                <span aria-hidden="true">›</span>
              </button>
            ))}
          </div>
        </Hoja>
      )}

      {gestion && (
        <Hoja titulo={t('gestionar')} cerrar={t('cerrar')} onClose={() => setGestion(false)}>
          <div className="overflow-hidden rounded border-[1.5px] bg-superficie">
            <Link href={paths.climaZona(campoId)} className={btnHoja} data-testid="ver-pronostico">
              {t('verPronostico')}
              <span aria-hidden="true">›</span>
            </Link>
            {role === 'responsable' && (
              <>
                <Link
                  href={`${paths.campoAccesos(campoId)}?invitar=1`}
                  className={btnHoja}
                  data-testid="invitar"
                >
                  {t('invitar')}
                  <span aria-hidden="true">›</span>
                </Link>
                <Link href={paths.campoEditar(campoId)} className={btnHoja}>
                  {t('editar')}
                  <span aria-hidden="true">›</span>
                </Link>
                <Link href={paths.campoAccesos(campoId)} className={btnHoja}>
                  {t('accesos')}
                  <span aria-hidden="true">›</span>
                </Link>
                <Link href={paths.campoInforme(campoId)} className={btnHoja} data-testid="informe">
                  {t('informe')}
                  <span aria-hidden="true">›</span>
                </Link>
              </>
            )}
          </div>
        </Hoja>
      )}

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

/** Hoja que sube desde abajo (celular). Se cierra con Escape, tocando afuera o con "Cerrar". */
function Hoja({
  titulo,
  cerrar,
  onClose,
  children,
}: {
  titulo: string;
  cerrar: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40">
      <button type="button" aria-label={cerrar} onClick={onClose} className="absolute inset-0" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className="relative w-full max-w-3xl space-y-3 rounded-t-2xl bg-fondo p-4 pb-6"
      >
        <h2 className="font-semibold text-lg">{titulo}</h2>
        {children}
      </div>
    </div>
  );
}
