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
            className="rounded border p-2"
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded border px-3 py-2 text-sm">
            {t('cancelar')}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded bg-green-700 px-3 py-2 text-sm text-white disabled:opacity-60"
          >
            {busy ? t('enviando') : t('enviar')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
