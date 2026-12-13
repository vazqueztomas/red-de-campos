'use client';

import type { InviteLinkItem } from '@campos/shared/invite-links';
import type { MemberRole } from '@campos/shared/members';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useState } from 'react';
import { useAuth } from '@/features/auth/auth-provider';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { type CreatedLink, invitarApi } from './client';
import { shortDate, whatsappUrl } from './whatsapp';

export const INVITE_ROLES: MemberRole[] = ['lector', 'editor', 'responsable'];
const ACCESS_DAYS = ['none', '30', '90', '365'] as const;
const VALID_DAYS = ['1', '7', '30'] as const;
const MANY_USES = 20;

const bigBtn =
  'inline-flex min-h-14 w-full items-center justify-center gap-2 rounded px-5 py-3 text-lg font-semibold disabled:opacity-50';
const primaryBtn = `${bigBtn} bg-cultivo text-white`;
const secondaryBtn = `${bigBtn} border-[1.5px] border-linea-fuerte bg-superficie text-tinta`;
const selectCls =
  'min-h-12 w-full rounded border-[1.5px] border-linea-fuerte bg-superficie px-3 py-2 text-base';

type T = ReturnType<typeof useTranslations<'invitar'>>;

function useErr() {
  const t = useTranslations('invitar');
  return (e: unknown) => errorMessage(t as never, 'errors', e, 'errors.generic');
}

/** Texto del mensaje de WhatsApp: nombra el campo, a quien invita y qué va a poder hacer. */
export function inviteMessage(
  t: T,
  o: {
    url: string;
    expiresAt: string;
    campo: string;
    role: MemberRole;
    label?: string | null;
    inviter?: string;
  },
) {
  const nombre = o.label?.split(/[ ,]/)[0]?.trim();
  return t('share.message', {
    nombre: nombre ? ` ${nombre}` : '',
    campo: o.campo,
    // Para el mensaje alcanza la primera parte, sin la advertencia ("Solo para gente…").
    que: t(`roles.${o.role}.desc`).split('. ')[0]!.replace(/\.$/, '').toLowerCase(),
    date: shortDate(o.expiresAt),
    url: o.url,
    inviter: o.inviter ? `— ${o.inviter}` : '',
  }).trim();
}

export function ComoFunciona() {
  const t = useTranslations('invitar');
  const steps = t.raw('help.steps') as string[];
  return (
    <details className="rounded border-[1.5px] bg-superficie p-3" data-testid="como-funciona">
      <summary className="min-h-10 cursor-pointer text-base font-semibold">
        {t('help.title')}
      </summary>
      <ol className="mt-2 list-decimal space-y-1 pl-6 text-base">
        {steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <p className="mt-2 text-sm text-tinta-2">{t('help.safety')}</p>
    </details>
  );
}

/** Botones para mandar un link ya armado: WhatsApp, copiar y QR. */
export function ShareLink({
  link,
  message,
  onDone,
}: {
  link: CreatedLink;
  message: string;
  onDone?: () => void;
}) {
  const t = useTranslations('invitar');
  const [copied, setCopied] = useState<'ok' | 'fallback' | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);

  useEffect(() => {
    if (!showQr || qr) return;
    let alive = true;
    void import('qrcode').then((QR) =>
      QR.toDataURL(link.url, { margin: 1, width: 320, errorCorrectionLevel: 'M' }).then((d) => {
        if (alive) setQr(d);
      }),
    );
    return () => {
      alive = false;
    };
  }, [showQr, qr, link.url]);

  return (
    <div className="flex flex-col gap-3" data-testid="share-link">
      <a
        href={whatsappUrl(message)}
        target="_blank"
        rel="noreferrer"
        className={`${bigBtn} bg-[#1f7a3d] text-white`}
      >
        <span aria-hidden>💬</span> {t('share.whatsapp')}
      </a>
      <button
        type="button"
        className={secondaryBtn}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link.url);
            setCopied('ok');
          } catch {
            setCopied('fallback');
          }
        }}
      >
        <span aria-hidden>📋</span> {t('share.copy')}
      </button>
      {copied === 'ok' && (
        <p role="status" className="text-base font-medium text-cultivo">
          {t('share.copied')}
        </p>
      )}
      {copied === 'fallback' && (
        <div className="flex flex-col gap-1">
          <p className="text-sm">{t('share.copyFallback')}</p>
          <input
            readOnly
            value={link.url}
            className={selectCls}
            onFocus={(e) => e.currentTarget.select()}
            aria-label={t('share.copy')}
          />
        </div>
      )}
      <button type="button" className={secondaryBtn} onClick={() => setShowQr((v) => !v)}>
        <span aria-hidden>▦</span> {showQr ? t('share.qrHide') : t('share.qr')}
      </button>
      {showQr && (
        <div className="flex flex-col items-center gap-2 rounded border-[1.5px] bg-white p-4">
          {qr ? (
            // biome-ignore lint/performance/noImgElement: data URL generada en el navegador
            <img src={qr} alt={t('share.qr')} width={280} height={280} data-testid="qr" />
          ) : (
            <p role="status">…</p>
          )}
          <p className="text-center text-base">{t('share.qrHint')}</p>
        </div>
      )}
      {onDone && (
        <button type="button" className="min-h-12 text-base underline" onClick={onDone}>
          {t('share.done')}
        </button>
      )}
    </div>
  );
}

function RoleChoice({ value, onChange }: { value: MemberRole; onChange: (r: MemberRole) => void }) {
  const t = useTranslations('invitar');
  const name = useId();
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-lg font-semibold">{t('panel.step1')}</legend>
      {INVITE_ROLES.map((r) => (
        <label
          key={r}
          className={`flex min-h-16 cursor-pointer items-start gap-3 rounded border-2 p-3 ${
            value === r ? 'border-cultivo bg-cultivo-suave' : 'border-linea-fuerte bg-superficie'
          }`}
        >
          <input
            type="radio"
            name={name}
            value={r}
            checked={value === r}
            onChange={() => onChange(r)}
            className="mt-1 size-6 accent-cultivo"
          />
          <span className="flex flex-col">
            <span className="text-lg font-semibold">{t(`roles.${r}.title`)}</span>
            <span className="text-base text-tinta-2">{t(`roles.${r}.desc`)}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function CreateForm({
  campoId,
  onCreated,
  onCancel,
}: {
  campoId: string;
  onCreated: (link: CreatedLink, role: MemberRole, label: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('invitar');
  const err = useErr();
  const labelId = useId();
  const [role, setRole] = useState<MemberRole>('lector');
  const [label, setLabel] = useState('');
  const [accessDays, setAccessDays] = useState<(typeof ACCESS_DAYS)[number]>('none');
  const [many, setMany] = useState(false);
  const [validDays, setValidDays] = useState<(typeof VALID_DAYS)[number]>('7');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const manyAllowed = role !== 'responsable';

  return (
    <form
      className="flex flex-col gap-5"
      data-testid="invitar-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const link = await invitarApi.create(campoId, {
            role,
            accessDays: accessDays === 'none' ? null : Number(accessDays),
            maxUses: many && manyAllowed ? MANY_USES : 1,
            validDays: Number(validDays),
            ...(label.trim() ? { label: label.trim() } : {}),
          });
          onCreated(link, role, label.trim());
        } catch (e2) {
          setError(err(e2));
        } finally {
          setBusy(false);
        }
      }}
    >
      <RoleChoice value={role} onChange={setRole} />
      <div className="flex flex-col gap-1">
        <label htmlFor={labelId} className="text-lg font-semibold">
          {t('panel.step2')}
        </label>
        <input
          id={labelId}
          value={label}
          maxLength={80}
          onChange={(e) => setLabel(e.target.value)}
          placeholder={t('panel.labelPlaceholder')}
          className={selectCls}
        />
      </div>
      <details className="rounded border-[1.5px] bg-superficie p-3">
        <summary className="min-h-10 cursor-pointer text-base font-semibold">
          {t('panel.more')}
        </summary>
        <div className="mt-3 flex flex-col gap-4">
          <label className="flex flex-col gap-1 text-base">
            {t('panel.accessDays')}
            <select
              value={accessDays}
              onChange={(e) => setAccessDays(e.target.value as typeof accessDays)}
              className={selectCls}
            >
              {ACCESS_DAYS.map((d) => (
                <option key={d} value={d}>
                  {t(`panel.accessDaysOptions.${d}`)}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="flex flex-col gap-2 text-base">
            <legend className="mb-1">{t('panel.maxUses')}</legend>
            <label className="flex min-h-12 items-center gap-3">
              <input
                type="radio"
                checked={!many || !manyAllowed}
                onChange={() => setMany(false)}
                className="size-5 accent-cultivo"
              />
              {t('panel.maxUsesOne')}
            </label>
            <label className="flex min-h-12 items-center gap-3">
              <input
                type="radio"
                checked={many && manyAllowed}
                disabled={!manyAllowed}
                onChange={() => setMany(true)}
                className="size-5 accent-cultivo"
              />
              {t('panel.maxUsesMany')}
            </label>
            {!manyAllowed && (
              <p className="text-sm text-tinta-2">{t('panel.maxUsesManyDisabled')}</p>
            )}
          </fieldset>
          <label className="flex flex-col gap-1 text-base">
            {t('panel.validDays')}
            <select
              value={validDays}
              onChange={(e) => setValidDays(e.target.value as typeof validDays)}
              className={selectCls}
            >
              {VALID_DAYS.map((d) => (
                <option key={d} value={d}>
                  {t(`panel.validDaysOptions.${d}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </details>
      {error && (
        <p role="alert" className="text-base text-peligro">
          {error}
        </p>
      )}
      <button type="submit" className={primaryBtn} disabled={busy}>
        {busy ? t('panel.creating') : t('panel.create')}
      </button>
      <button type="button" className="min-h-12 text-base underline" onClick={onCancel}>
        {t('panel.cancel')}
      </button>
    </form>
  );
}

function LinkRow({
  link,
  onResend,
  onRevoke,
}: {
  link: InviteLinkItem;
  onResend: (l: InviteLinkItem) => Promise<void>;
  onRevoke: (l: InviteLinkItem) => Promise<void>;
}) {
  const t = useTranslations('invitar');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };
  const active = link.state === 'active';
  return (
    <li
      className="flex flex-col gap-2 rounded border-[1.5px] bg-superficie p-3"
      data-testid={`link-${link.id}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-lg font-semibold">{link.label || t('list.sinNombre')}</p>
        <span
          className={`rounded px-2 py-0.5 text-sm font-semibold ${
            active
              ? 'bg-aviso text-aviso-tinta'
              : link.state === 'used'
                ? 'bg-cultivo-suave text-cultivo'
                : 'bg-fondo text-tinta-2'
          }`}
        >
          {t(`list.state.${link.state}`)}
        </span>
      </div>
      <p className="text-base">{t(`roles.${link.role}.title`)}</p>
      {link.maxUses > 1 && (
        <p className="text-sm text-tinta-2">
          {t('list.uses', { used: link.usesCount, max: link.maxUses })}
        </p>
      )}
      {active && (
        <p className="text-sm text-tinta-2">
          {t('list.expiresOn', { date: shortDate(link.expiresAt) })}
        </p>
      )}
      {link.uses.map((u) => (
        <p key={u.userId} className="text-sm">
          ✓ {t('list.joined', { nombre: u.nombre, date: shortDate(u.createdAt) })}
        </p>
      ))}
      {(active || link.state === 'expired') && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            className="inline-flex min-h-12 items-center rounded bg-cultivo px-4 py-2 font-semibold text-white disabled:opacity-50"
            onClick={() => run(() => onResend(link))}
          >
            {t('list.resend')}
          </button>
          {active &&
            (confirming ? (
              <span className="flex flex-wrap items-center gap-2 text-base">
                {t('list.revokeConfirm')}
                <button
                  type="button"
                  disabled={busy}
                  className="inline-flex min-h-12 items-center rounded bg-peligro px-4 py-2 font-semibold text-white"
                  onClick={() => run(() => onRevoke(link))}
                >
                  {t('list.revokeYes')}
                </button>
                <button
                  type="button"
                  className="inline-flex min-h-12 items-center rounded border-[1.5px] border-linea-fuerte px-4 py-2 font-semibold"
                  onClick={() => setConfirming(false)}
                >
                  {t('list.revokeNo')}
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="inline-flex min-h-12 items-center rounded border-[1.5px] border-peligro px-4 py-2 font-semibold text-peligro"
                onClick={() => setConfirming(true)}
              >
                {t('list.revoke')}
              </button>
            ))}
        </div>
      )}
      {(active || link.state === 'expired') && (
        <p className="text-sm text-tinta-2">{t('list.resendHint')}</p>
      )}
    </li>
  );
}

type View =
  | { kind: 'closed' }
  | { kind: 'form' }
  | { kind: 'share'; link: CreatedLink; role: MemberRole; label: string | null };

/**
 * Invitar por link (sin email): elegir qué puede hacer la persona, armar el link y mandarlo por
 * WhatsApp, copiarlo o mostrar un QR. Debajo, las invitaciones enviadas con "volver a enviar" y
 * "anular".
 */
export function InvitarPanel({
  campoId,
  startOpen = false,
}: {
  campoId: string;
  startOpen?: boolean;
}) {
  const t = useTranslations('invitar');
  const err = useErr();
  const { user } = useAuth();
  const [view, setView] = useState<View>(startOpen ? { kind: 'form' } : { kind: 'closed' });
  const [links, setLinks] = useState<InviteLinkItem[]>([]);
  const [campoName, setCampoName] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [showOld, setShowOld] = useState(false);

  const reload = useCallback(async () => {
    try {
      setLinks((await invitarApi.list(campoId)).links);
    } catch {}
  }, [campoId]);

  useEffect(() => {
    void reload();
    void api<{ name: string }>(`/campos/${campoId}`)
      .then((c) => setCampoName(c.name))
      .catch(() => {});
  }, [campoId, reload]);

  const current = links.filter((l) => l.state === 'active');
  const old = links.filter((l) => l.state !== 'active');

  return (
    <section
      aria-labelledby="sec-invitar"
      className="flex flex-col gap-4"
      data-testid="invitar-panel"
      id="invitar"
    >
      <h2 id="sec-invitar" className="text-xl font-semibold">
        {t('panel.title')}
      </h2>
      {notice && (
        <p
          role={notice.ok ? 'status' : 'alert'}
          className={notice.ok ? 'text-base text-cultivo' : 'text-base text-peligro'}
        >
          {notice.text}
        </p>
      )}
      {view.kind === 'closed' && (
        <>
          <p className="text-base">{t('panel.intro')}</p>
          <button type="button" className={primaryBtn} onClick={() => setView({ kind: 'form' })}>
            <span aria-hidden>＋</span> {t('panel.open')}
          </button>
        </>
      )}
      {view.kind === 'form' && (
        <CreateForm
          campoId={campoId}
          onCancel={() => setView({ kind: 'closed' })}
          onCreated={(link, role, label) => {
            setNotice(null);
            setView({ kind: 'share', link, role, label: label || null });
            void reload();
          }}
        />
      )}
      {view.kind === 'share' && (
        <div className="flex flex-col gap-3 rounded border-2 border-cultivo bg-cultivo-suave p-4">
          <p className="text-lg font-semibold">{t('share.title')}</p>
          <p className="text-base">
            {view.label ? `${view.label} · ` : ''}
            {t(`roles.${view.role}.title`)} ·{' '}
            {t('list.expiresOn', { date: shortDate(view.link.expiresAt) })}
          </p>
          <ShareLink
            link={view.link}
            message={inviteMessage(t, {
              url: view.link.url,
              expiresAt: view.link.expiresAt,
              campo: campoName,
              role: view.role,
              label: view.label,
              inviter: user?.nombre,
            })}
            onDone={() => setView({ kind: 'closed' })}
          />
        </div>
      )}

      <ComoFunciona />

      <div className="flex flex-col gap-2">
        <h3 className="text-lg font-semibold">{t('list.title')}</h3>
        {links.length === 0 && <p className="text-base text-tinta-2">{t('list.empty')}</p>}
        <ul className="flex flex-col gap-3">
          {[...current, ...(showOld ? old : [])].map((l) => (
            <LinkRow
              key={l.id}
              link={l}
              onResend={async (item) => {
                try {
                  const link = await invitarApi.renew(campoId, item.id);
                  setView({ kind: 'share', link, role: item.role, label: item.label });
                  await reload();
                  document.getElementById('invitar')?.scrollIntoView({ behavior: 'smooth' });
                } catch (e) {
                  setNotice({ ok: false, text: err(e) });
                }
              }}
              onRevoke={async (item) => {
                try {
                  await invitarApi.revoke(campoId, item.id);
                  setNotice({ ok: true, text: t('list.revoked') });
                  await reload();
                } catch (e) {
                  setNotice({ ok: false, text: err(e) });
                }
              }}
            />
          ))}
        </ul>
        {old.length > 0 && !showOld && (
          <button
            type="button"
            className="min-h-12 self-start text-base underline"
            onClick={() => setShowOld(true)}
          >
            {t('list.showMore', { count: old.length })}
          </button>
        )}
      </div>
    </section>
  );
}
