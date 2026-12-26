'use client';

import type { MemberRole } from '@campos/shared/members';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/features/auth/auth-provider';
import { InvitarPanel } from '@/features/invitar/invitar-panel';
import { ApiError } from '@/lib/api';
import { useEmailEnabled } from '@/lib/app-config';
import { errorMessage } from '@/lib/error-message';
import { paths } from '@/lib/routes';
import { accesosApi } from './client';
import { dateInputToIso, formatDate, isoToDateInput, tomorrowInput } from './dates';
import {
  type AccessRequestItem,
  type ExpiryChoice,
  expiryChoiceToDays,
  type Member,
  type PendingInvitation,
} from './types';

const ROLES: MemberRole[] = ['responsable', 'editor', 'lector'];
const EXPIRY_CHOICES: ExpiryChoice[] = ['default', '30', '90', '365', 'none'];

type Feedback = { kind: 'ok' | 'error'; text: string } | null;

function useGestionT() {
  return useTranslations('acceso');
}

/** Link de invitación para compartir a mano (solo cuando la API no manda emails). */
function InviteLinkBox({ url }: { url: string }) {
  const t = useGestionT();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="invite-link">
      <input
        readOnly
        value={url}
        aria-label={t('gestion.invite.copyLink')}
        className="min-w-0 flex-1 rounded border px-2 py-1 text-sm"
        onFocus={(e) => e.currentTarget.select()}
      />
      <button
        type="button"
        className="rounded border px-3 py-1 text-sm"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
          } catch {}
        }}
      >
        {copied ? t('gestion.invite.copied') : t('gestion.invite.copyLink')}
      </button>
    </div>
  );
}

function Message({ feedback }: { feedback: Feedback }) {
  const ref = useRef<HTMLParagraphElement>(null);
  // El aviso está arriba de la pantalla: si se guardó algo más abajo, se lleva a la vista.
  useEffect(() => {
    if (feedback) ref.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [feedback]);
  if (!feedback) return null;
  return (
    <p
      ref={ref}
      role={feedback.kind === 'error' ? 'alert' : 'status'}
      className={feedback.kind === 'error' ? 'text-sm text-peligro' : 'text-sm text-cultivo'}
    >
      {feedback.text}
    </p>
  );
}

export function AccesosScreen({
  campoId,
  startInvite = false,
}: {
  campoId: string;
  startInvite?: boolean;
}) {
  const t = useGestionT();
  const emailEnabled = useEmailEnabled();
  const { user } = useAuth();
  const [requests, setRequests] = useState<AccessRequestItem[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<PendingInvitation[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'forbidden' | 'error'>('loading');
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [r, m, i] = await Promise.all([
        accesosApi.requests(campoId),
        accesosApi.members(campoId),
        accesosApi.invitations(campoId),
      ]);
      setRequests(r.items);
      setMembers(m.members);
      setInvitations(i.invitations);
      setState('ready');
    } catch (e) {
      setState(
        e instanceof ApiError && (e.status === 403 || e.status === 404) ? 'forbidden' : 'error',
      );
    }
  }, [campoId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const fail = (e: unknown) =>
    setFeedback({
      kind: 'error',
      text: errorMessage(t, 'gestion.errors', e, 'gestion.genericError'),
    });
  const done = async (text: string) => {
    setFeedback({ kind: 'ok', text });
    await reload();
  };

  if (state === 'loading') {
    return (
      <p className="p-6" role="status">
        {t('gestion.loading')}
      </p>
    );
  }
  if (state === 'forbidden') return <p className="p-6">{t('gestion.forbidden')}</p>;
  if (state === 'error') {
    return (
      <p className="p-6" role="alert">
        {t('gestion.loadError')}
      </p>
    );
  }

  return (
    <main
      className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-6"
      data-testid="accesos-screen"
    >
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl leading-tight">{t('gestion.title')}</h1>
        <Link
          href={paths.campoCompleta(campoId)}
          className="inline-flex min-h-11 items-center text-base font-semibold text-cultivo underline"
        >
          {t('gestion.back')}
        </Link>
      </header>
      <Message feedback={feedback} />

      <InvitarPanel campoId={campoId} startOpen={startInvite} />

      <RequestsSection
        requests={requests}
        onDecide={async (r, body, okText) => {
          try {
            await accesosApi.decide(r.id, body);
            await done(okText);
          } catch (e) {
            fail(e);
            await reload();
          }
        }}
      />

      <MembersSection
        members={members}
        selfId={user?.id}
        onSave={async (m, body) => {
          try {
            await accesosApi.updateMember(campoId, m.userId, body);
            await done(t('gestion.members.saved'));
          } catch (e) {
            fail(e);
          }
        }}
        onRevoke={async (m) => {
          try {
            await accesosApi.revokeMember(campoId, m.userId);
            await done(t('gestion.members.revoked'));
          } catch (e) {
            fail(e);
          }
        }}
      />

      {/* Invitación por email: queda para cuando se activen los emails (hoy se invita por link). */}
      {emailEnabled && (
        <InviteSection
          onInvite={async (body) => {
            try {
              const res = await accesosApi.invite(campoId, body);
              setInviteLink(res.inviteUrl ?? null);
              await done(
                t(res.inviteUrl ? 'gestion.invite.invitedLink' : `gestion.invite.${res.status}`, {
                  email: body.email,
                }),
              );
              return true;
            } catch (e) {
              fail(e);
              return false;
            }
          }}
        />
      )}

      {inviteLink && <InviteLinkBox url={inviteLink} />}

      {(emailEnabled || invitations.length > 0) && <InvitationsSection invitations={invitations} />}
    </main>
  );
}

function RequestsSection({
  requests,
  onDecide,
}: {
  requests: AccessRequestItem[];
  onDecide: (
    r: AccessRequestItem,
    body:
      | { decision: 'reject' }
      | { decision: 'approve'; role: 'lector' | 'editor'; expiresInDays?: number | null },
    okText: string,
  ) => Promise<void>;
}) {
  const t = useGestionT();
  return (
    <section aria-labelledby="sec-requests" className="flex flex-col gap-3">
      <h2 id="sec-requests" className="text-xl">
        {t('gestion.requests.title')}
      </h2>
      {requests.length === 0 && (
        <p className="text-sm text-tinta-2">{t('gestion.requests.empty')}</p>
      )}
      <ul className="flex flex-col gap-3">
        {requests.map((r) => (
          <RequestRow key={r.id} request={r} onDecide={onDecide} />
        ))}
      </ul>
    </section>
  );
}

function RequestRow({
  request,
  onDecide,
}: {
  request: AccessRequestItem;
  onDecide: React.ComponentProps<typeof RequestsSection>['onDecide'];
}) {
  const t = useGestionT();
  const [role, setRole] = useState<'lector' | 'editor'>('lector');
  const [expiry, setExpiry] = useState<ExpiryChoice>('default');
  const [busy, setBusy] = useState(false);
  const s = request.solicitante;
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="rounded border-[1.5px] bg-superficie p-3" data-testid={`request-${request.id}`}>
      <p className="font-medium">{t('gestion.requests.from', { nombre: s.nombre })}</p>
      {s.actividad && (
        <p className="text-sm">{t('gestion.requests.activity', { actividad: s.actividad })}</p>
      )}
      {s.empresa && (
        <p className="text-sm">{t('gestion.requests.company', { empresa: s.empresa })}</p>
      )}
      {request.message && (
        <p className="text-sm">{t('gestion.requests.message', { message: request.message })}</p>
      )}
      <div className="mt-2 flex flex-wrap items-end gap-3">
        <label className="flex flex-col text-sm">
          {t('gestion.requests.role')}
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as 'lector' | 'editor')}
            className="min-h-12 rounded border-[1.5px] border-linea-fuerte bg-superficie px-3 py-2"
          >
            <option value="lector">{t('gestion.roles.lector')}</option>
            <option value="editor">{t('gestion.roles.editor')}</option>
          </select>
        </label>
        <label className="flex flex-col text-sm">
          {t('gestion.requests.expiry')}
          <select
            value={expiry}
            onChange={(e) => setExpiry(e.target.value as ExpiryChoice)}
            className="min-h-12 rounded border-[1.5px] border-linea-fuerte bg-superficie px-3 py-2"
          >
            {EXPIRY_CHOICES.map((c) => (
              <option key={c} value={c}>
                {t(`gestion.expiry.${c}`)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={busy}
          className="inline-flex min-h-12 items-center justify-center rounded bg-cultivo px-4 py-2 font-semibold text-white disabled:opacity-50"
          onClick={() =>
            run(() =>
              onDecide(
                request,
                { decision: 'approve', role, expiresInDays: expiryChoiceToDays(expiry) },
                t('gestion.requests.approved'),
              ),
            )
          }
        >
          {t('gestion.requests.approve')}
        </button>
        <button
          type="button"
          disabled={busy}
          className="inline-flex min-h-12 items-center justify-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 py-2 font-semibold disabled:opacity-50"
          onClick={() =>
            run(() => onDecide(request, { decision: 'reject' }, t('gestion.requests.rejected')))
          }
        >
          {t('gestion.requests.reject')}
        </button>
      </div>
    </li>
  );
}

function MembersSection({
  members,
  selfId,
  onSave,
  onRevoke,
}: {
  members: Member[];
  selfId: string | undefined;
  onSave: (m: Member, body: { role?: MemberRole; expiresAt?: string | null }) => Promise<void>;
  onRevoke: (m: Member) => Promise<void>;
}) {
  const t = useGestionT();
  return (
    <section aria-labelledby="sec-members" className="flex flex-col gap-3">
      <h2 id="sec-members" className="text-xl">
        {t('gestion.members.title')}
      </h2>
      {members.length === 0 && <p className="text-sm text-tinta-2">{t('gestion.members.empty')}</p>}
      <ul className="flex flex-col gap-3">
        {members.map((m) => (
          <MemberRow
            key={m.userId}
            member={m}
            isSelf={m.userId === selfId}
            // El único responsable no se puede degradar ni revocar: el campo quedaría sin dueño.
            soloResponsable={
              m.role === 'responsable' &&
              members.filter((x) => x.role === 'responsable' && !x.expired).length <= 1
            }
            onSave={onSave}
            onRevoke={onRevoke}
          />
        ))}
      </ul>
    </section>
  );
}

function MemberRow({
  member,
  isSelf,
  soloResponsable,
  onSave,
  onRevoke,
}: {
  member: Member;
  isSelf: boolean;
  soloResponsable: boolean;
  onSave: React.ComponentProps<typeof MembersSection>['onSave'];
  onRevoke: React.ComponentProps<typeof MembersSection>['onRevoke'];
}) {
  const t = useGestionT();
  const [role, setRole] = useState<MemberRole>(member.role);
  const [date, setDate] = useState(isoToDateInput(member.expiresAt));
  const [confirming, setConfirming] = useState(false);
  const dirty = role !== member.role || date !== isoToDateInput(member.expiresAt);
  return (
    <li
      className="rounded border-[1.5px] bg-superficie p-3"
      data-testid={`member-${member.userId}`}
    >
      <p className="font-medium">
        {member.nombre}{' '}
        {isSelf && <span className="text-sm text-tinta-2">{t('gestion.members.you')}</span>}
      </p>
      <p className="text-sm text-tinta-2">{member.email}</p>
      <p className="text-sm">
        {member.expired ? (
          <strong>{t('gestion.expired')}</strong>
        ) : member.expiresAt ? (
          t('gestion.expiresOn', { date: formatDate(member.expiresAt) })
        ) : (
          t('gestion.noExpiry')
        )}
      </p>
      {soloResponsable ? null : (
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <label className="flex flex-col text-sm">
            {t('gestion.members.role', { nombre: member.nombre })}
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as MemberRole)}
              className="min-h-12 rounded border-[1.5px] border-linea-fuerte bg-superficie px-3 py-2"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {t(`gestion.roles.${r}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col text-sm">
            {t('gestion.members.expiresAt', { nombre: member.nombre })}
            <input
              type="date"
              value={date}
              min={tomorrowInput()}
              onChange={(e) => setDate(e.target.value)}
              className="min-h-12 rounded border-[1.5px] border-linea-fuerte bg-superficie px-3 py-2"
            />
          </label>
          <button
            type="button"
            disabled={!dirty}
            className="inline-flex min-h-12 items-center justify-center rounded bg-cultivo px-4 py-2 font-semibold text-white disabled:opacity-50"
            onClick={() => {
              const body: { role?: MemberRole; expiresAt?: string | null } = {};
              if (role !== member.role) body.role = role;
              if (date !== isoToDateInput(member.expiresAt)) body.expiresAt = dateInputToIso(date);
              void onSave(member, body);
            }}
          >
            {t('gestion.members.save')}
          </button>
          {confirming ? (
            <span className="flex items-center gap-2 text-sm">
              {t('gestion.members.revokeConfirm', { nombre: member.nombre })}
              <button
                type="button"
                className="inline-flex min-h-12 items-center justify-center rounded bg-peligro px-4 py-2 font-semibold text-white"
                onClick={() => {
                  setConfirming(false);
                  void onRevoke(member);
                }}
              >
                {t('gestion.members.revokeYes')}
              </button>
              <button
                type="button"
                className="inline-flex min-h-12 items-center justify-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 py-2 font-semibold"
                onClick={() => setConfirming(false)}
              >
                {t('gestion.members.revokeNo')}
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="inline-flex min-h-12 items-center justify-center rounded border-[1.5px] border-peligro bg-superficie px-4 py-2 font-semibold text-peligro"
              onClick={() => setConfirming(true)}
            >
              {t('gestion.members.revoke')}
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function InviteSection({
  onInvite,
}: {
  onInvite: (body: {
    email: string;
    role: MemberRole;
    expiresAt: string | null;
  }) => Promise<boolean>;
}) {
  const t = useGestionT();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<MemberRole>('lector');
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <section aria-labelledby="sec-invite" className="flex flex-col gap-3">
      <h2 id="sec-invite" className="text-xl">
        {t('gestion.invite.title')}
      </h2>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const ok = await onInvite({ email: email.trim(), role, expiresAt: dateInputToIso(date) });
          setBusy(false);
          if (ok) {
            setEmail('');
            setDate('');
          }
        }}
      >
        <label className="flex flex-col text-sm">
          {t('gestion.invite.email')}
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="min-h-12 rounded border-[1.5px] border-linea-fuerte bg-superficie px-3 py-2"
          />
        </label>
        <label className="flex flex-col text-sm">
          {t('gestion.invite.role')}
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as MemberRole)}
            className="min-h-12 rounded border-[1.5px] border-linea-fuerte bg-superficie px-3 py-2"
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t(`gestion.roles.${r}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col text-sm">
          {t('gestion.invite.expiresAt')}
          <input
            type="date"
            value={date}
            min={tomorrowInput()}
            onChange={(e) => setDate(e.target.value)}
            className="min-h-12 rounded border-[1.5px] border-linea-fuerte bg-superficie px-3 py-2"
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex min-h-12 items-center justify-center rounded bg-cultivo px-4 py-2 font-semibold text-white disabled:opacity-50"
        >
          {t('gestion.invite.submit')}
        </button>
      </form>
    </section>
  );
}

function InvitationsSection({ invitations }: { invitations: PendingInvitation[] }) {
  const t = useGestionT();
  return (
    <section aria-labelledby="sec-invitations" className="flex flex-col gap-3">
      <h2 id="sec-invitations" className="text-xl">
        {t('gestion.invitations.title')}
      </h2>
      {invitations.length === 0 && (
        <p className="text-sm text-tinta-2">{t('gestion.invitations.empty')}</p>
      )}
      <ul className="flex flex-col gap-2">
        {invitations.map((i) => (
          <li
            key={i.id}
            className="rounded border-[1.5px] bg-superficie p-3 text-sm"
            data-testid={`invitation-${i.id}`}
          >
            <p className="font-medium">{i.email}</p>
            <p>
              {t(`gestion.roles.${i.role}`)} ·{' '}
              {i.expiresAtAccess
                ? t('gestion.expiresOn', { date: formatDate(i.expiresAtAccess) })
                : t('gestion.noExpiry')}
            </p>
            <p className="text-tinta-2">
              {t('gestion.invitations.tokenExpires', { date: formatDate(i.tokenExpiresAt) })}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
