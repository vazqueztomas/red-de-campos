'use client';

import { PUSH_GROUPS, type PushGroup, type PushStateDto } from '@campos/shared/push';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { currentEnv, detectSupport, type PushSupport, urlBase64ToUint8Array } from './browser';
import { avisosApi } from './client';

const BTN =
  'inline-flex min-h-14 w-full items-center justify-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 py-2 text-lg font-semibold disabled:opacity-50';

/**
 * Avisos push de este dispositivo: activar/desactivar y elegir qué avisar. El permiso del navegador
 * se pide solo al tocar "Activar avisos" (nunca al abrir la app).
 */
export function AvisosPanel() {
  const t = useTranslations('notificaciones.avisos');
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [state, setState] = useState<PushStateDto | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [denied, setDenied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const refresh = useCallback(async (sup: PushSupport) => {
    try {
      setState(await avisosApi.state());
      if (sup === 'supported') {
        const reg = await navigator.serviceWorker.getRegistration();
        setSubscribed(Boolean(await reg?.pushManager.getSubscription()));
        setDenied(Notification.permission === 'denied');
      }
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    const sup = detectSupport(currentEnv());
    setSupport(sup);
    void refresh(sup);
  }, [refresh]);

  const enable = async () => {
    if (!state?.publicKey) return;
    setBusy(true);
    setError(false);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setDenied(permission === 'denied');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(state.publicKey),
        }));
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      setState(await avisosApi.subscribe(json));
      setSubscribed(true);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    setError(false);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        setState(await avisosApi.unsubscribe(sub.endpoint));
        await sub.unsubscribe();
      }
      setSubscribed(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (group: PushGroup, value: boolean) => {
    if (!state) return;
    const prev = state;
    setState({ ...state, groups: { ...state.groups, [group]: value } });
    try {
      setState(await avisosApi.setPreferences({ [group]: value }));
    } catch {
      setState(prev);
      setError(true);
    }
  };

  if (support === null || (state && !state.configured)) {
    return state && !state.configured ? (
      <p className="text-sm text-tinta-2" data-testid="avisos-unavailable">
        {t('unavailable')}
      </p>
    ) : null;
  }

  return (
    <section
      className="flex flex-col gap-3 rounded border-[1.5px] border-linea-fuerte bg-superficie p-4"
      data-testid="avisos"
      aria-labelledby="avisos-title"
    >
      <h2 id="avisos-title" className="text-xl">
        {t('title')}
      </h2>
      <p className="text-base text-tinta-2">{t('intro')}</p>

      {support === 'unsupported' && <p role="status">{t('unsupported')}</p>}
      {support === 'ios-install' && <p role="status">{t('iosInstall')}</p>}
      {support === 'supported' && denied && <p role="status">{t('denied')}</p>}

      {support === 'supported' && !denied && (
        <div className="flex flex-col gap-2">
          {subscribed ? (
            <>
              <p role="status" className="font-semibold text-cultivo">
                {t('on')}
              </p>
              <button type="button" className={BTN} disabled={busy} onClick={disable}>
                {busy ? t('working') : t('disable')}
              </button>
            </>
          ) : (
            <button type="button" className={BTN} disabled={busy || !state} onClick={enable}>
              {busy ? t('working') : t('enable')}
            </button>
          )}
          {state && state.devices > 1 && (
            <p className="text-xs text-tinta-2">{t('otherDevices', { count: state.devices })}</p>
          )}
        </div>
      )}

      {state && (subscribed || state.devices > 0) && (
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-base font-semibold">{t('whichTitle')}</legend>
          {PUSH_GROUPS.map((g) => (
            <label key={g} className="flex min-h-14 items-start gap-3 border-t border-linea py-2">
              <input
                type="checkbox"
                className="mt-1"
                checked={state.groups[g]}
                onChange={(e) => toggle(g, e.target.checked)}
              />
              <span className="flex flex-col">
                <span>{t(`groups.${g}.label`)}</span>
                <span className="text-sm text-tinta-2">{t(`groups.${g}.hint`)}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      <p className="text-xs text-tinta-2">{t('privacy')}</p>
      {error && <p role="alert">{t('error')}</p>}
    </section>
  );
}
