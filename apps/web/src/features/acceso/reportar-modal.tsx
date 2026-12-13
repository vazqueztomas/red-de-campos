'use client';

import { ReporteTipo } from '@campos/shared/moderation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { createReporte } from './api';
import { Modal } from './modal';
import { useErrorText } from './use-error-text';

const TIPOS = ReporteTipo.options;

export function ReportarModal({
  campoId,
  onClose,
  onSent,
}: {
  campoId: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const t = useTranslations('acceso.reporte');
  const errorText = useErrorText();
  const [tipo, setTipo] = useState<(typeof TIPOS)[number]>('falso');
  const [detalle, setDetalle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createReporte(campoId, {
        tipo,
        ...(detalle.trim() ? { detalle: detalle.trim() } : {}),
      });
      onSent();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <Modal title={t('titulo')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <fieldset className="flex flex-col gap-1 text-sm">
          <legend className="mb-1">{t('tipo')}</legend>
          {TIPOS.map((v) => (
            <label key={v} className="flex items-center gap-2">
              <input
                type="radio"
                name="tipo"
                value={v}
                checked={tipo === v}
                onChange={() => setTipo(v)}
              />
              {t(`tipos.${v}`)}
            </label>
          ))}
        </fieldset>
        <label className="flex flex-col gap-1 text-sm">
          {t('detalle')}
          <textarea
            value={detalle}
            onChange={(e) => setDetalle(e.target.value)}
            maxLength={2000}
            rows={3}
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
