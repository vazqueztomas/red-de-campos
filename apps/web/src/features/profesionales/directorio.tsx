'use client';

import {
  PROFESIONAL_TIPOS,
  type Profesional,
  type ProfesionalesPage,
  ProfesionalesPageSchema,
} from '@campos/shared/profesionales';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { btnSecondary, inputCls } from '@/features/campo-form/ui';
import { useDebounced } from '@/features/search/use-debounced';
import { api } from '@/lib/api';
import { paths } from '@/lib/routes';
import { InvitarProfesional } from './invitar-profesional';
import { usePartidos, useProvincias } from './use-areas';

/** Directorio de profesionales: solo con sesión; muestra zona y experiencia, nunca contacto ni campos ajenos. */
export function Directorio() {
  const t = useTranslations('profesionales');
  const provincias = useProvincias();
  const [q, setQ] = useState('');
  const [tipo, setTipo] = useState('');
  const [area1Id, setArea1Id] = useState('');
  const [area2Id, setArea2Id] = useState('');
  const partidos = usePartidos(area1Id);
  const qDeb = useDebounced(q, 300);
  const [items, setItems] = useState<Profesional[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'error'>('cargando');

  const cargar = useCallback(
    async (desde?: string) => {
      try {
        const page: ProfesionalesPage = await api('/profesionales', {
          query: {
            q: qDeb || undefined,
            tipo: tipo || undefined,
            area1Id: area1Id || undefined,
            area2Id: area2Id || undefined,
            cursor: desde,
          },
          schema: ProfesionalesPageSchema,
        });
        setItems((cur) => (desde ? [...cur, ...page.profesionales] : page.profesionales));
        setCursor(page.nextCursor);
        setEstado('ok');
      } catch {
        setEstado('error');
      }
    },
    [qDeb, tipo, area1Id, area2Id],
  );

  useEffect(() => {
    setEstado('cargando');
    void cargar();
  }, [cargar]);

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4" data-testid="directorio">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl leading-tight">{t('directorio.titulo')}</h1>
        <Link href={paths.perfilProfesional()} className={btnSecondary} data-testid="mi-perfil">
          {t('directorio.miPerfil')}
        </Link>
      </div>
      <p className="text-sm text-tinta-2">{t('directorio.intro')}</p>

      <div className="grid gap-3 rounded-sm border-[1.5px] border-linea bg-tarjeta p-3 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className="text-sm font-semibold">{t('directorio.buscar')}</span>
          <input
            type="search"
            className={inputCls}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            data-testid="directorio-q"
          />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">{t('directorio.tipo')}</span>
          <select className={inputCls} value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="">{t('directorio.todosTipos')}</option>
            {PROFESIONAL_TIPOS.map((x) => (
              <option key={x} value={x}>
                {t(`tipos.${x}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-semibold">{t('directorio.provincia')}</span>
          <select
            className={inputCls}
            value={area1Id}
            onChange={(e) => {
              setArea1Id(e.target.value);
              setArea2Id('');
            }}
          >
            <option value="">{t('directorio.todasProvincias')}</option>
            {provincias.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        {area1Id && partidos.length > 0 && (
          <label className="block sm:col-span-2">
            <span className="text-sm font-semibold">{t('directorio.partido')}</span>
            <select
              className={inputCls}
              value={area2Id}
              onChange={(e) => setArea2Id(e.target.value)}
            >
              <option value="">{t('directorio.todosPartidos')}</option>
              {partidos.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {estado === 'cargando' && <p>{t('directorio.cargando')}</p>}
      {estado === 'error' && (
        <p role="alert" className="text-peligro">
          {t('directorio.error')}
        </p>
      )}
      {estado === 'ok' && items.length === 0 && (
        <p className="text-tinta-2" data-testid="directorio-vacio">
          {t('directorio.vacio')}
        </p>
      )}
      <ul className="space-y-3">
        {items.map((p) => (
          <ProfesionalCard key={p.id} p={p} />
        ))}
      </ul>
      {cursor && (
        <button type="button" className={btnSecondary} onClick={() => void cargar(cursor)}>
          {t('directorio.masResultados')}
        </button>
      )}
    </main>
  );
}

function ProfesionalCard({ p }: { p: Profesional }) {
  const t = useTranslations('profesionales');
  const [abierto, setAbierto] = useState(false);
  const zonas = p.zonas.map((z) => z.name).join(', ');
  return (
    <li
      className="space-y-2 rounded-sm border-[1.5px] border-linea bg-tarjeta p-3"
      data-testid="profesional"
    >
      <div>
        <p className="text-lg font-semibold">{p.nombre}</p>
        <p className="text-sm text-tinta-2">
          {t(`tipos.${p.tipo}`)}
          {p.empresa ? ` · ${p.empresa}` : ''}
        </p>
      </div>
      {p.especialidades.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {p.especialidades.map((e) => (
            <li key={e} className="rounded-sm bg-fondo px-2 py-1 text-xs font-semibold">
              {e}
            </li>
          ))}
        </ul>
      )}
      {p.bio && <p className="whitespace-pre-wrap text-sm">{p.bio}</p>}
      <p className="text-sm">{zonas ? t('card.zona', { zonas }) : t('card.sinZona')}</p>
      <p className="text-sm">{t('card.campos', { n: p.camposVisitados })}</p>
      {p.partidosVisitados.length > 0 && (
        <p className="text-sm text-tinta-2">
          {t('card.partidos', { lista: p.partidosVisitados.join(', ') })}
        </p>
      )}
      {abierto ? (
        <InvitarProfesional p={p} onClose={() => setAbierto(false)} />
      ) : (
        <button type="button" className={btnSecondary} onClick={() => setAbierto(true)}>
          {t('card.invitar')}
        </button>
      )}
    </li>
  );
}
