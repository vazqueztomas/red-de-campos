'use client';

import type { CampoContacto } from '@campos/shared/campos';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { btnSecondary } from '@/features/campo-form/ui';
import { ApiError, api } from '@/lib/api';
import { ContactoBotones } from './contacto-botones';

/**
 * Ficha pública: el número no viene con la ficha. Se pide al tocar "Ver contacto" (la API
 * limita cuántos contactos por hora puede pedir cada persona).
 */
export function VerContacto({
  campoId,
  campoNombre,
  countryCode,
}: {
  campoId: string;
  campoNombre: string;
  countryCode: string;
}) {
  const t = useTranslations('campo.contacto');
  const [estado, setEstado] = useState<
    { s: 'idle' } | { s: 'cargando' } | { s: 'ok'; c: CampoContacto } | { s: 'error'; msg: string }
  >({ s: 'idle' });

  async function pedir() {
    setEstado({ s: 'cargando' });
    try {
      const c = await api<CampoContacto>(`/campos/${campoId}/contacto`);
      setEstado({ s: 'ok', c });
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null;
      const msg =
        code === 'rate_limited'
          ? t('limite')
          : code === 'contacto_no_disponible'
            ? t('noDisponible')
            : t('error');
      setEstado({ s: 'error', msg });
    }
  }

  return (
    <section className="space-y-2" data-testid="ver-contacto">
      <h2 className="text-lg">{t('titulo')}</h2>
      {estado.s === 'ok' ? (
        <ContactoBotones
          nombre={estado.c.nombre}
          telefono={estado.c.telefono}
          countryCode={countryCode}
          campoNombre={campoNombre}
        />
      ) : (
        <>
          <p className="text-sm text-tinta-2">{t('verAyuda')}</p>
          <button
            type="button"
            className={btnSecondary}
            disabled={estado.s === 'cargando'}
            onClick={() => void pedir()}
          >
            {estado.s === 'cargando' ? t('cargando') : t('ver')}
          </button>
          {estado.s === 'error' && (
            <p role="alert" className="text-sm text-peligro">
              {estado.msg}
            </p>
          )}
        </>
      )}
    </section>
  );
}
