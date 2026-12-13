'use client';

import { contactoLinks } from '@campos/shared/campos';
import { useTranslations } from 'next-intl';
import { btnPrimary, btnSecondary } from '@/features/campo-form/ui';

interface Props {
  /** Nombre del contacto (si no hay, "el responsable"). */
  nombre: string | null;
  telefono: string;
  countryCode: string;
  /** Nombre del campo: va en el mensaje prearmado de WhatsApp. */
  campoNombre: string;
}

/** Botones "WhatsApp" y "Llamar" para el contacto del campo (con texto, no solo íconos). */
export function ContactoBotones({ nombre, telefono, countryCode, campoNombre }: Props) {
  const t = useTranslations('campo.contacto');
  const quien = nombre?.trim() || t('responsable');
  const links = contactoLinks(telefono, countryCode, t('mensaje', { campo: campoNombre }));
  return (
    <div className="space-y-2" data-testid="contacto-botones">
      <p className="text-sm">
        {nombre ? <span className="font-medium">{nombre}</span> : null}
        {nombre ? ' · ' : null}
        <span className="tabular-nums">{telefono}</span>
      </p>
      {links ? (
        <div className="flex flex-wrap gap-2">
          <a
            href={links.whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            className={btnPrimary}
            aria-label={t('whatsappAria', { nombre: quien })}
          >
            {t('whatsapp')}
          </a>
          <a
            href={links.llamar}
            className={btnSecondary}
            aria-label={t('llamarAria', { nombre: quien })}
          >
            {t('llamar')}
          </a>
        </div>
      ) : (
        <p className="text-sm text-tinta-2">{t('telefonoInvalido', { telefono })}</p>
      )}
    </div>
  );
}
