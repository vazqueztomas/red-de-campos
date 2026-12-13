'use client';

import { useTranslations } from 'next-intl';
import { paths } from '@/lib/routes';
import { whatsappUrl } from './whatsapp';

/**
 * Compartir la ficha pública por WhatsApp: quien la recibe ve el campo (sin ubicación exacta)
 * y desde ahí pide acceso. No da permisos: el responsable aprueba la solicitud.
 */
export function CompartirCampo({ campoId, campoName }: { campoId: string; campoName: string }) {
  const t = useTranslations('invitar.compartirCampo');
  return (
    <button
      type="button"
      data-testid="compartir-campo"
      className="inline-flex min-h-12 items-center justify-center gap-2 self-start rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 py-2 font-semibold"
      onClick={() => {
        const url = `${window.location.origin}${paths.campo(campoId)}`;
        window.open(whatsappUrl(t('message', { campo: campoName, url })), '_blank', 'noopener');
      }}
    >
      <span aria-hidden>💬</span> {t('button')}
    </button>
  );
}
