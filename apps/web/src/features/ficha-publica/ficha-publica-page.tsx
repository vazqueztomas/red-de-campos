'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import {
  type AccessRequestRow,
  type CampoPublicoResponse,
  cancelAccessRequest,
  fetchCampo,
  fetchMisCampos,
  pendingStore,
  vencePronto,
} from '@/features/acceso/api';
import { ReportarModal } from '@/features/acceso/reportar-modal';
import { SolicitarModal } from '@/features/acceso/solicitar-modal';
import { useErrorText } from '@/features/acceso/use-error-text';
import { ApiError } from '@/lib/api';
import { paths } from '@/lib/routes';
import { UbicacionMapa } from './ubicacion-mapa';

/** Datos que muestra la ficha pública (sirve también si el usuario tiene acceso y vence pronto). */
type Ficha = Omit<CampoPublicoResponse, 'access' | 'pendingRequestId'>;

type View =
  | { kind: 'loading' }
  | { kind: 'redirecting' }
  | { kind: 'error'; notFound: boolean }
  | {
      kind: 'ready';
      ficha: Ficha;
      access: 'none' | 'pending';
      /** Acceso vigente que vence pronto: se ofrece pedir extensión. */
      expiresAt: string | null;
      requestId: string | null;
    };

/**
 * Despacha `/campos/[id]`: sin acceso (none|pending) muestra la ficha pública; con acceso vigente
 * redirige a la ficha completa, salvo que venza en ≤7 días (ahí ofrece pedir la extensión).
 */
export function FichaPublicaPage({ id }: { id: string }) {
  const t = useTranslations('campo.publica');
  const ta = useTranslations('acceso');
  const router = useRouter();
  const errorText = useErrorText();
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [modal, setModal] = useState<'solicitar' | 'reportar' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `router` es estable
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const campo = await fetchCampo(id);
        if (cancelled) return;
        if (campo.access === 'none' || campo.access === 'pending') {
          const requestId =
            campo.access === 'pending' ? (campo.pendingRequestId ?? pendingStore.get(id)) : null;
          if (campo.access === 'none') pendingStore.clear(id);
          setView({
            kind: 'ready',
            ficha: campo,
            access: campo.access,
            expiresAt: null,
            requestId,
          });
          return;
        }
        // Con acceso vigente: ¿vence pronto?
        let expiresAt: string | null = null;
        try {
          const mine = (await fetchMisCampos()).items.find((c) => c.id === id);
          if (mine && vencePronto(mine.expiresAt)) expiresAt = mine.expiresAt;
        } catch {
          // Sin /me/campos se va directo a la ficha completa.
        }
        if (cancelled) return;
        if (!expiresAt) {
          setView({ kind: 'redirecting' });
          router.replace(paths.campoCompleta(id));
          return;
        }
        setView({ kind: 'ready', ficha: campo, access: 'none', expiresAt, requestId: null });
      } catch (e) {
        if (!cancelled)
          setView({ kind: 'error', notFound: e instanceof ApiError && e.status === 404 });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const onCreated = useCallback(
    (row: AccessRequestRow) => {
      pendingStore.set(id, row.id);
      setModal(null);
      setNotice(ta('solicitud.enviada'));
      setView((v) =>
        v.kind === 'ready' ? { ...v, access: 'pending', expiresAt: null, requestId: row.id } : v,
      );
    },
    [id, ta],
  );

  async function cancelar(requestId: string) {
    setBusy(true);
    setError(null);
    try {
      await cancelAccessRequest(requestId);
      pendingStore.clear(id);
      setNotice(ta('pendiente.cancelada'));
      setView((v) => (v.kind === 'ready' ? { ...v, access: 'none', requestId: null } : v));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  if (view.kind === 'loading' || view.kind === 'redirecting') {
    return (
      <p className="p-6" role="status">
        {t('cargando')}
      </p>
    );
  }
  if (view.kind === 'error') {
    return (
      <p className="p-6" role="alert">
        {view.notFound ? t('noEncontrado') : t('error')}
      </p>
    );
  }

  const { ficha, access, expiresAt, requestId } = view;
  const zona = [ficha.area2?.name, ficha.area1?.name].filter(Boolean).join(', ');
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 p-4" data-testid="ficha-publica">
      <header>
        <h1 className="text-2xl font-semibold">{ficha.name}</h1>
        <p className="text-sm opacity-70">{[ficha.localidad, zona].filter(Boolean).join(' · ')}</p>
      </header>

      {expiresAt && (
        <section className="rounded border border-amber-400 bg-amber-50 p-3 text-sm text-neutral-900">
          <p>{ta('extension.aviso', { fecha: new Date(expiresAt).toLocaleDateString('es-AR') })}</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => setModal('solicitar')}
              className="rounded bg-green-700 px-3 py-2 text-white"
            >
              {ta('extension.pedir')}
            </button>
            <Link href={paths.campoCompleta(id)} className="rounded border px-3 py-2">
              {ta('extension.irFicha')}
            </Link>
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-1 font-medium">{t('ubicacion')}</h2>
        <UbicacionMapa lat={ficha.ubicacionAprox.lat} lng={ficha.ubicacionAprox.lng} />
        <p className="mt-1 text-xs opacity-70">{t('ubicacionAviso')}</p>
      </section>

      <dl className="grid grid-cols-2 gap-2 text-sm">
        <div>
          <dt className="opacity-70">{t('superficie')}</dt>
          <dd>{t('superficieValor', { rango: ficha.superficieRango })}</dd>
        </div>
        {ficha.responsableNombre && (
          <div data-testid="responsable">
            <dd>{t('responsable', { nombre: ficha.responsableNombre })}</dd>
          </div>
        )}
      </dl>

      {notice && (
        <p role="status" className="text-sm text-green-800">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      {!expiresAt && access === 'none' && (
        <>
          <p className="text-sm">{t('sinAcceso')}</p>
          <button
            type="button"
            onClick={() => setModal('solicitar')}
            className="self-start rounded bg-green-700 px-4 py-2 text-white"
          >
            {t('solicitar')}
          </button>
        </>
      )}

      {access === 'pending' && (
        <section className="rounded border p-3 text-sm" data-testid="solicitud-pendiente">
          <p className="font-medium">{ta('pendiente.estado')}</p>
          <p>{ta('pendiente.detalle')}</p>
          {requestId && (
            <button
              type="button"
              disabled={busy}
              onClick={() => cancelar(requestId)}
              className="mt-2 rounded border px-3 py-2 disabled:opacity-60"
            >
              {busy ? ta('pendiente.cancelando') : ta('pendiente.cancelar')}
            </button>
          )}
        </section>
      )}

      <button
        type="button"
        onClick={() => setModal('reportar')}
        className="self-start text-sm underline"
      >
        {ta('reporte.boton')}
      </button>

      {modal === 'solicitar' && (
        <SolicitarModal
          campoId={id}
          campoName={ficha.name}
          extension={Boolean(expiresAt)}
          onClose={() => setModal(null)}
          onCreated={onCreated}
        />
      )}
      {modal === 'reportar' && (
        <ReportarModal
          campoId={id}
          onClose={() => setModal(null)}
          onSent={() => {
            setModal(null);
            setNotice(ta('reporte.enviado'));
          }}
        />
      )}
    </main>
  );
}
