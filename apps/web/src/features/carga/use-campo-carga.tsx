'use client';

import type { FullCampo } from '@campos/shared/campos';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useState } from 'react';
import { ApiError, api } from '@/lib/api';
import { leerFicha } from '@/lib/offline/fichas';
import { paths } from '@/lib/routes';

export type CampoRol = 'responsable' | 'editor' | 'lector';
export type CampoCarga = FullCampo & { access: string };

type State =
  | { status: 'loading' }
  | { status: 'error'; code: string }
  | { status: 'ready'; campo: CampoCarga; rol: CampoRol | null };

const ROLES = ['responsable', 'editor', 'lector'];

/**
 * Sin conexión: arma el campo y el rol desde la ficha guardada en IndexedDB (la última que se abrió
 * con red). Si el acceso ya venció según esa copia, no se usa: el servidor lo rechazaría igual.
 */
export async function campoDesdeFichaLocal(
  campoId: string,
  now = new Date(),
): Promise<{ campo: CampoCarga; rol: CampoRol } | null> {
  const copia = await leerFicha(campoId);
  const data = copia?.data as
    | { campo?: FullCampo; role?: string; expiresAt?: string | null }
    | undefined;
  if (!data?.campo || !data.role || !ROLES.includes(data.role)) return null;
  if (data.expiresAt && new Date(data.expiresAt).getTime() <= now.getTime()) return null;
  return {
    campo: { ...data.campo, access: data.role },
    rol: data.role as CampoRol,
  };
}

/** Carga el campo y el rol del usuario (`access`). */
export function useCampoCarga(campoId: string): State {
  const [state, setState] = useState<State>({ status: 'loading' });
  useEffect(() => {
    let alive = true;
    api<CampoCarga>(`/campos/${campoId}`)
      .then((campo) => {
        if (!alive) return;
        const rol = ROLES.includes(campo.access) ? (campo.access as CampoRol) : null;
        setState({ status: 'ready', campo, rol });
      })
      .catch(async (e) => {
        const code = e instanceof ApiError ? e.code : 'unknown';
        if (code === 'network_error') {
          const local = await campoDesdeFichaLocal(campoId);
          if (local) {
            if (alive) setState({ status: 'ready', ...local });
            return;
          }
        }
        if (alive) setState({ status: 'error', code });
      });
    return () => {
      alive = false;
    };
  }, [campoId]);
  return state;
}

/** Quién puede cargar qué: los datos del campo los escribe responsable/editor; novedades, todos. */
export function puedeEscribir(rol: CampoRol | null): boolean {
  return rol === 'responsable' || rol === 'editor';
}

/**
 * Marco común de los formularios de carga: carga el campo, resuelve permisos y delega el render.
 * `permiso: 'datos'` exige responsable/editor; `'novedad'` deja pasar también al lector.
 */
export function CargaGate({
  campoId,
  permiso,
  testId,
  children,
}: {
  campoId: string;
  permiso: 'datos' | 'novedad';
  testId: string;
  children: (campo: CampoCarga, rol: CampoRol) => ReactNode;
}) {
  const t = useTranslations('carga.comun');
  const state = useCampoCarga(campoId);

  if (state.status === 'loading') {
    return (
      <p role="status" className="p-6">
        {t('cargando')}
      </p>
    );
  }
  if (state.status === 'error') {
    return (
      <p role="alert" className="p-6 text-peligro">
        {state.code === 'not_found' ? t('noEncontrado') : t('errorCarga')}
      </p>
    );
  }
  const { campo, rol } = state;
  const permitido = permiso === 'novedad' ? rol !== null : puedeEscribir(rol);
  if (!rol || !permitido) {
    return (
      <main className="space-y-3 p-6" data-testid={`${testId}-prohibido`}>
        <p role="alert">{t('soloEscritura')}</p>
        <Link href={paths.campoCompleta(campoId)} className="underline">
          {t('volver')}
        </Link>
      </main>
    );
  }
  return (
    <main className="mx-auto max-w-xl space-y-4 p-4" data-testid={testId}>
      {children(campo, rol)}
    </main>
  );
}
