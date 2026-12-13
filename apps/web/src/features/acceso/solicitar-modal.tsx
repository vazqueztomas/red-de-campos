'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { type AccessRequestRow, createAccessRequest } from './api';
import { Modal } from './modal';
import { useErrorText } from './use-error-text';

export function SolicitarModal({
  campoId,
  campoName,
  extension = false,
  onClose,
  onCreated,
}: {
  campoId: string;
  campoName: string;
  /** Pedido de extensión del acceso vigente. */
  extension?: boolean;
  onClose: () => void;
  onCreated: (row: AccessRequestRow) => void;
}) {
  const t = useTranslations('acceso.solicitud');
  const errorText = useErrorText();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onCreated(await createAccessRequest(campoId, message.trim() || undefined));
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <Modal title={extension ? t('tituloExtension') : t('titulo')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <p className="text-sm">
          {extension ? t('introExtension', { campo: campoName }) : t('intro', { campo: campoName })}
        </p>
        <label className="flex flex-col gap-1 text-sm">
          {t('mensaje')}
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={1000}
            rows={4}
            placeholder={t('mensajePlaceholder')}
            className="rounded border-[1.5px] bg-superficie p-2"
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-peligro">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-12 items-center justify-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 py-2 font-semibold text-sm"
          >
            {t('cancelar')}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-12 items-center justify-center rounded bg-cultivo px-4 py-2 font-semibold text-white disabled:opacity-60"
          >
            {busy ? t('enviando') : t('enviar')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
