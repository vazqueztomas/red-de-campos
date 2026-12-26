'use client';

import {
  MAX_ESPECIALIDADES,
  type PerfilPropio,
  PerfilPropioSchema,
  PROFESIONAL_TIPOS,
  type ProfesionalTipo,
} from '@campos/shared/profesionales';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { btnPrimary, inputCls } from '@/features/campo-form/ui';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { paths } from '@/lib/routes';
import { usePartidos, useProvincias } from './use-areas';

const BIO_MAX = 500;

/** Perfil propio del directorio de profesionales. Nace oculto: aparecer es una decisión de la persona. */
export function PerfilForm() {
  const t = useTranslations('profesionales');
  const provincias = useProvincias();
  const [cargado, setCargado] = useState(false);
  const [perfil, setPerfil] = useState<PerfilPropio | null>(null);
  const [visible, setVisible] = useState(false);
  const [tipo, setTipo] = useState<ProfesionalTipo>('muestreador');
  const [especialidades, setEspecialidades] = useState('');
  const [bio, setBio] = useState('');
  const [area1Id, setArea1Id] = useState('');
  const [area2Ids, setArea2Ids] = useState<string[]>([]);
  const [estado, setEstado] = useState<'idle' | 'guardando' | 'ok' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const partidos = usePartidos(area1Id);

  useEffect(() => {
    let alive = true;
    api('/me/perfil-profesional', { schema: PerfilPropioSchema })
      .then((p) => {
        if (!alive) return;
        setPerfil(p);
        setVisible(p.visible);
        setTipo(p.tipo);
        setEspecialidades(p.especialidades.join(', '));
        setBio(p.bio);
        setArea1Id(p.area1Id ?? '');
        setArea2Ids(p.area2Ids);
        setCargado(true);
      })
      .catch(() => alive && setCargado(true));
    return () => {
      alive = false;
    };
  }, []);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setEstado('guardando');
    try {
      const saved = await api('/me/perfil-profesional', {
        method: 'PUT',
        body: {
          visible,
          tipo,
          especialidades: especialidades
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, MAX_ESPECIALIDADES),
          bio,
          area1Id: area1Id || null,
          area2Ids: area1Id ? area2Ids : [],
        },
        schema: PerfilPropioSchema,
      });
      setPerfil(saved);
      setEstado('ok');
    } catch (err) {
      setErrorMsg(errorMessage(t as never, 'perfil', err, 'perfil.error'));
      setEstado('error');
    }
  }

  if (!cargado) return <p className="p-4">{t('perfil.cargando')}</p>;

  return (
    <main className="mx-auto max-w-xl space-y-4 p-4" data-testid="perfil-profesional">
      <h1 className="text-2xl leading-tight">{t('perfil.titulo')}</h1>
      <p className="text-sm text-tinta-2">{t('perfil.intro')}</p>
      {perfil?.moderado && (
        <p role="alert" className="rounded border-[1.5px] bg-aviso p-3 text-sm text-aviso-tinta">
          {t('perfil.moderado')}
        </p>
      )}
      <form onSubmit={guardar} className="space-y-4">
        <label className="flex min-h-12 items-start gap-3 rounded border-[1.5px] bg-superficie p-3">
          <input
            type="checkbox"
            className="mt-1 size-5"
            checked={visible}
            onChange={(e) => setVisible(e.target.checked)}
            data-testid="perfil-visible"
          />
          <span>
            <span className="font-semibold">{t('perfil.visible')}</span>
            <span className="block text-sm text-tinta-2">{t('perfil.visibleAyuda')}</span>
          </span>
        </label>

        <label className="block">
          <span className="text-sm font-semibold">{t('perfil.tipo')}</span>
          <select
            className={inputCls}
            value={tipo}
            onChange={(e) => setTipo(e.target.value as ProfesionalTipo)}
          >
            {PROFESIONAL_TIPOS.map((x) => (
              <option key={x} value={x}>
                {t(`tipos.${x}`)}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-sm font-semibold">{t('perfil.especialidades')}</span>
          <input
            className={inputCls}
            value={especialidades}
            onChange={(e) => setEspecialidades(e.target.value)}
            data-testid="perfil-especialidades"
          />
          <span className="text-sm text-tinta-2">{t('perfil.especialidadesAyuda')}</span>
        </label>

        <label className="block">
          <span className="text-sm font-semibold">{t('perfil.bio')}</span>
          <textarea
            className={inputCls}
            rows={4}
            maxLength={BIO_MAX}
            value={bio}
            placeholder={t('perfil.bioPlaceholder')}
            onChange={(e) => setBio(e.target.value)}
          />
          <span className="text-sm text-tinta-2">
            {t('perfil.bioRestan', { n: BIO_MAX - bio.length })}
          </span>
        </label>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">{t('perfil.zona')}</legend>
          <label className="block">
            <span className="text-sm">{t('perfil.provincia')}</span>
            <select
              className={inputCls}
              value={area1Id}
              onChange={(e) => {
                setArea1Id(e.target.value);
                setArea2Ids([]);
              }}
              data-testid="perfil-provincia"
            >
              <option value="">{t('perfil.sinProvincia')}</option>
              {provincias.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          {area1Id && partidos.length > 0 && (
            <div>
              <p className="text-sm">{t('perfil.partidos')}</p>
              <ul className="mt-1 grid max-h-56 grid-cols-2 gap-1 overflow-y-auto">
                {partidos.map((a) => (
                  <li key={a.id}>
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={area2Ids.includes(a.id)}
                        onChange={(e) =>
                          setArea2Ids((cur) =>
                            e.target.checked
                              ? [...cur, a.id].slice(0, 10)
                              : cur.filter((x) => x !== a.id),
                          )
                        }
                      />
                      {a.name}
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </fieldset>

        {perfil && (
          <p className="text-sm text-tinta-2">
            {t('perfil.campos', { n: perfil.camposVisitados })}
          </p>
        )}

        <button type="submit" className={btnPrimary} disabled={estado === 'guardando'}>
          {estado === 'guardando' ? t('perfil.guardando') : t('perfil.guardar')}
        </button>
        {estado === 'ok' && (
          <p role="status" className="text-sm text-cultivo">
            {t('perfil.guardado')}
          </p>
        )}
        {estado === 'error' && (
          <p role="alert" className="text-sm text-peligro">
            {errorMsg}
          </p>
        )}
      </form>
      <Link href={paths.profesionales()} className="inline-flex min-h-12 items-center underline">
        {t('perfil.verDirectorio')}
      </Link>
    </main>
  );
}
