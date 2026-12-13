'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '@/lib/error-message';
import { paths } from '@/lib/routes';
import { type Paged, type SaCampo, superAdminApi } from './client';
import { btnDanger, btnSecondary, card, fmtDia, input } from './shell';
import { Pager, useDebounced } from './users';

function CampoItem({ c, onChange }: { c: SaCampo; onChange: () => void }) {
  const t = useTranslations('superadmin');
  const [phone, setPhone] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const act = async (fn: () => Promise<unknown>) => {
    setMsg(null);
    try {
      await fn();
      onChange();
    } catch (e) {
      setMsg(errorMessage(t, 'errors', e, 'actionError'));
    }
  };
  return (
    <li className={`${card} flex flex-col gap-1`} data-testid={`sa-campo-${c.id}`}>
      <span className="flex flex-wrap items-center gap-2">
        <strong>{c.name}</strong>
        {c.moderatedHiddenAt ? (
          <span className="rounded bg-peligro-suave px-2 text-xs font-bold text-peligro">
            {t('campos.ocultoModeracion')}
          </span>
        ) : (
          c.hidden && (
            <span className="rounded bg-crema px-2 text-xs font-bold">{t('campos.oculto')}</span>
          )
        )}
        {c.deletedAt && <span className="text-xs text-tinta-2">{t('campos.borrado')}</span>}
      </span>
      <span className="text-sm">
        {c.localidad}
        {c.provincia && `, ${c.provincia}`} · {fmtDia(c.createdAt)}
      </span>
      <span className="text-sm text-tinta-2">
        {t('campos.datos', { ha: c.superficieHa, miembros: c.miembros, lluvias: c.lluvias })}
      </span>
      {c.responsable && (
        <span className="text-sm">
          {t('campos.responsable', { nombre: '' })}
          {c.responsableId ? (
            <Link href={paths.superadminUsuario(c.responsableId)} className="underline">
              {c.responsable}
            </Link>
          ) : (
            c.responsable
          )}
        </span>
      )}
      {c.contactoTelefono && (
        <span className="flex flex-wrap items-center gap-2 text-sm">
          {t('campos.contacto', { tel: phone ?? c.contactoTelefono })}
          {phone === null && (
            <button
              type="button"
              className="underline"
              onClick={() =>
                void superAdminApi.revealCampoPhone(c.id).then((r) => setPhone(r.telefono ?? ''))
              }
            >
              {t('usuario.revelar')}
            </button>
          )}
        </span>
      )}
      <div className="mt-1 flex flex-wrap gap-2">
        {!c.deletedAt && (
          <Link href={paths.campo(c.id)} className={btnSecondary}>
            {t('campos.ver')}
          </Link>
        )}
        {c.moderatedHiddenAt ? (
          <button
            type="button"
            className={btnSecondary}
            onClick={() => void act(() => superAdminApi.unhideCampo(c.id))}
          >
            {t('campos.mostrar')}
          </button>
        ) : (
          !open && (
            <button type="button" className={btnSecondary} onClick={() => setOpen(true)}>
              {t('campos.ocultar')}
            </button>
          )
        )}
      </div>
      {open && !c.moderatedHiddenAt && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void act(() => superAdminApi.hideCampo(c.id, motivo));
          }}
        >
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {t('campos.motivo')}
            <input
              required
              minLength={3}
              maxLength={500}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className={input}
            />
          </label>
          <button type="submit" className={btnDanger}>
            {t('campos.ocultar')}
          </button>
        </form>
      )}
      {msg && <p role="alert">{msg}</p>}
    </li>
  );
}

export function SuperAdminCampos() {
  const t = useTranslations('superadmin');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<SaCampo> | null>(null);
  const [error, setError] = useState(false);
  const dq = useDebounced(q);

  const load = useCallback(() => {
    superAdminApi
      .campos(dq, page)
      .then(setData)
      .catch(() => setError(true));
  }, [dq, page]);
  useEffect(load, [load]);

  return (
    <div className="flex flex-col gap-3" data-testid="superadmin-campos">
      <input
        type="search"
        aria-label={t('campos.buscar')}
        placeholder={t('campos.buscar')}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setPage(1);
        }}
        className={input}
      />
      {error && <p role="alert">{t('error')}</p>}
      {!data && !error && <p>{t('loading')}</p>}
      {data && (
        <>
          <p className="text-sm text-tinta-2">{t('campos.total', { n: data.total })}</p>
          {data.items.length === 0 ? (
            <p>{t('campos.vacio')}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {data.items.map((c) => (
                <CampoItem key={c.id} c={c} onChange={load} />
              ))}
            </ul>
          )}
          <Pager page={data.page} total={data.total} pageSize={data.pageSize} onPage={setPage} />
        </>
      )}
    </div>
  );
}
