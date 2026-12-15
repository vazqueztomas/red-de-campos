'use client';

import type { Profesional } from '@campos/shared/profesionales';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { btnPrimary, btnSecondary, inputCls } from '@/features/campo-form/ui';
import type { MiCampo } from '@/features/home/types';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';

const DIAS = ['30', '90', '365', 'none'] as const;

/** "Invitar a mi campo": el responsable elige campo, rol y duración; el profesional recibe un aviso. */
export function InvitarProfesional({ p, onClose }: { p: Profesional; onClose: () => void }) {
  const t = useTranslations('profesionales');
  const [campos, setCampos] = useState<MiCampo[] | null>(null);
  const [campoId, setCampoId] = useState('');
  const [role, setRole] = useState<'lector' | 'editor'>('lector');
  const [dias, setDias] = useState<(typeof DIAS)[number]>('30');
  const [estado, setEstado] = useState<'idle' | 'enviando' | 'ok' | 'error'>('idle');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    let alive = true;
    api<{ items: MiCampo[] }>('/me/campos')
      .then((r) => alive && setCampos(r.items.filter((c) => c.role === 'responsable')))
      .catch(() => alive && setCampos([]));
    return () => {
      alive = false;
    };
  }, []);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEstado('enviando');
    try {
      await api(`/profesionales/${p.id}/invitar`, {
        method: 'POST',
        body: { campoId, role, accessDays: dias === 'none' ? null : Number(dias) },
      });
      setEstado('ok');
    } catch (err) {
      setMsg(errorMessage(t as never, 'invitar', err, 'invitar.error'));
      setEstado('error');
    }
  }

  if (estado === 'ok') {
    const campo = campos?.find((c) => c.id === campoId)?.name ?? '';
    return (
      <p role="status" className="text-sm text-cultivo" data-testid="invitar-ok">
        {t('invitar.ok', { nombre: p.nombre, campo })}
      </p>
    );
  }
  if (campos && campos.length === 0) {
    return (
      <div className="space-y-2">
        <p className="text-sm">{t('invitar.sinCampos')}</p>
        <button type="button" className={btnSecondary} onClick={onClose}>
          {t('invitar.cancelar')}
        </button>
      </div>
    );
  }
  return (
    <form onSubmit={enviar} className="space-y-3" data-testid="invitar-form">
      <label className="block">
        <span className="text-sm font-semibold">{t('invitar.campo')}</span>
        <select
          className={inputCls}
          value={campoId}
          onChange={(e) => setCampoId(e.target.value)}
          required
        >
          <option value="">{t('invitar.elegirCampo')}</option>
          {campos?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="text-sm font-semibold">{t('invitar.rol')}</span>
        <select
          className={inputCls}
          value={role}
          onChange={(e) => setRole(e.target.value as 'lector' | 'editor')}
        >
          {(['lector', 'editor'] as const).map((r) => (
            <option key={r} value={r}>
              {t(`invitar.roles.${r}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="text-sm font-semibold">{t('invitar.dias')}</span>
        <select
          className={inputCls}
          value={dias}
          onChange={(e) => setDias(e.target.value as (typeof DIAS)[number])}
        >
          {DIAS.map((d) => (
            <option key={d} value={d}>
              {t(`invitar.diasOpciones.${d}`)}
            </option>
          ))}
        </select>
      </label>
      <p className="text-sm text-tinta-2">{t('invitar.aviso', { nombre: p.nombre })}</p>
      <div className="flex gap-2">
        <button type="submit" className={btnPrimary} disabled={!campoId || estado === 'enviando'}>
          {estado === 'enviando' ? t('invitar.enviando') : t('invitar.enviar')}
        </button>
        <button type="button" className={btnSecondary} onClick={onClose}>
          {t('invitar.cancelar')}
        </button>
      </div>
      {estado === 'error' && (
        <p role="alert" className="text-sm text-peligro">
          {msg}
        </p>
      )}
    </form>
  );
}
