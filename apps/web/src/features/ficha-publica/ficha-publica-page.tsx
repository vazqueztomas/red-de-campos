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
import { formatDate } from '@/features/accesos/dates';
import { btnPrimary, btnSecondary } from '@/features/campo-form/ui';
import { CondicionesPrevias } from '@/features/clima/condiciones-previas';
import { VerContacto } from '@/features/contacto/ver-contacto';
import { CompartirCampo } from '@/features/invitar/compartir-campo';
import { SueloReferenciaBloque } from '@/features/suelo-referencia/suelo-referencia';
import { ApiError } from '@/lib/api';
import { paths } from '@/lib/routes';
import { DatosPublicosBloque } from './datos-publicos';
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
        <h1 className="text-2xl leading-tight">{ficha.name}</h1>
        <p className="mt-1 text-tinta-2">{[ficha.localidad, zona].filter(Boolean).join(' · ')}</p>
      </header>

      {expiresAt && (
        <section className="rounded-sm border border-aviso-borde bg-aviso p-3 text-sm text-tinta">
          <p>{ta('extension.aviso', { fecha: formatDate(expiresAt) })}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => setModal('solicitar')} className={btnPrimary}>
              {ta('extension.pedir')}
            </button>
            <Link href={paths.campoCompleta(id)} className={btnSecondary}>
              {ta('extension.irFicha')}
            </Link>
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-lg">{t('ubicacion')}</h2>
        <UbicacionMapa
          lat={ficha.ubicacionAprox.lat}
          lng={ficha.ubicacionAprox.lng}
          nombre={ficha.name}
        />
        <p className="mt-1 text-xs text-tinta-2">{t('ubicacionAviso')}</p>
        <Link
          href={paths.climaZona(id)}
          className={`${btnSecondary} mt-2`}
          data-testid="ver-pronostico"
        >
          {t('verPronostico')}
        </Link>
      </section>

      {ficha.contactoDisponible && (
        <VerContacto campoId={id} campoNombre={ficha.name} countryCode={ficha.countryCode} />
      )}

      <dl className="grid grid-cols-2 gap-2">
        <div className="rounded-sm border-[1.5px] border-linea bg-tarjeta p-3">
          <dt className="text-sm text-tinta-2">{t('superficie')}</dt>
          <dd className="font-display text-lg font-bold tabular-nums">
            {t('superficieValor', { rango: ficha.superficieRango })}
          </dd>
        </div>
        {ficha.responsableNombre && (
          <div
            data-testid="responsable"
            className="rounded-sm border-[1.5px] border-linea bg-tarjeta p-3 font-semibold"
          >
            <dd>{t('responsable', { nombre: ficha.responsableNombre })}</dd>
          </div>
        )}
      </dl>

      {ficha.datosPublicos && ficha.datosPublicos !== 'nada' && (
        <DatosPublicosBloque campoId={id} />
      )}

      <CondicionesPrevias campoId={id} />
      <SueloReferenciaBloque campoId={id} />

      {notice && (
        <p role="status" className="text-sm text-cultivo">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-peligro">
          {error}
        </p>
      )}

      {!expiresAt && access === 'none' && (
        <>
          <p className="text-sm">{t('sinAcceso')}</p>
          <button
            type="button"
            onClick={() => setModal('solicitar')}
            className={`${btnPrimary} w-full sm:w-auto sm:self-start`}
          >
            {t('solicitar')}
          </button>
        </>
      )}

      {access === 'pending' && (
        <section
          className="rounded-sm border-[1.5px] border-linea bg-tarjeta p-3 text-sm"
          data-testid="solicitud-pendiente"
        >
          <p className="font-medium">{ta('pendiente.estado')}</p>
          <p>{ta('pendiente.detalle')}</p>
          {requestId && (
            <button
              type="button"
              disabled={busy}
              onClick={() => cancelar(requestId)}
              className={`${btnSecondary} mt-2 disabled:opacity-60`}
            >
              {busy ? ta('pendiente.cancelando') : ta('pendiente.cancelar')}
            </button>
          )}
        </section>
      )}

      <CompartirCampo campoId={id} campoName={ficha.name} />

      <button
        type="button"
        onClick={() => setModal('reportar')}
        className="min-h-11 self-start text-sm text-tinta-2 underline"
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
