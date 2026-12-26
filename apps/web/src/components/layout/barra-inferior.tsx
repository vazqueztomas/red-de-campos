'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Hoja } from '@/components/hoja';
import { Icono, type NombreIcono } from '@/components/ui/lote';
import { useUnreadCount } from '@/features/notificaciones/bell';
import { pantallaDe } from '@/features/opiniones/opinion-link';
import { paths } from '@/lib/routes';

/** Pantallas de carga/edición: llevan su propio botón fijo abajo y la barra no se muestra. */
const FORMULARIO = /\/(nuevo|nueva|editar|informe)(\/|$)/;

export function mostrarBarra(pathname: string): boolean {
  return !FORMULARIO.test(pathname);
}

function activa(pathname: string, ruta: string): boolean {
  return ruta === '/' ? pathname === '/' : pathname === ruta || pathname.startsWith(`${ruta}/`);
}

const clase = (on: boolean) =>
  `relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-xs ${
    on ? 'font-bold text-cultivo' : 'font-semibold text-tinta-2'
  }`;

/**
 * Barra de navegación global (celular): las cinco entradas más usadas y un "Menú" con el resto.
 * Siempre abajo; las barras de pestañas de cada ficha van arriba para no apilar dos barras.
 */
export function BarraInferior({ onLogout }: { onLogout: () => void }) {
  const t = useTranslations('common');
  const pathname = usePathname();
  const avisos = useUnreadCount();
  const [menu, setMenu] = useState(false);

  const items: { ruta: string; icono: NombreIcono; label: string; testid?: string }[] = [
    { ruta: paths.home(), icono: 'inicio', label: t('nav.home') },
    { ruta: paths.buscar(), icono: 'buscar', label: t('nav.search') },
    { ruta: paths.recorrido(), icono: 'ruta', label: t('nav.route') },
  ];
  const enlaces: { ruta: string; icono: NombreIcono; label: string }[] = [
    { ruta: paths.visitas(), icono: 'visitas', label: t('nav.visits') },
    { ruta: paths.compararCampos(), icono: 'comparar', label: t('nav.compare') },
    { ruta: paths.climaZona(), icono: 'lluvia', label: t('nav.weather') },
    { ruta: paths.profesionales(), icono: 'gente', label: t('nav.pros') },
    { ruta: paths.perfilProfesional(), icono: 'gente', label: t('nav.myProfile') },
    { ruta: paths.opiniones(pantallaDe(pathname)), icono: 'lista', label: t('nav.feedback') },
  ];
  const enMenu = enlaces.some((e) => activa(pathname, e.ruta.split('?')[0] ?? e.ruta));

  return (
    <>
      <nav
        aria-label={t('nav.principal')}
        data-testid="barra-inferior"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t-[1.5px] border-linea bg-superficie px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))]"
      >
        {items.map((i) => (
          <Link
            key={i.ruta}
            href={i.ruta}
            aria-current={activa(pathname, i.ruta) ? 'page' : undefined}
            className={clase(activa(pathname, i.ruta))}
          >
            <Icono nombre={i.icono} className="size-6" />
            {i.label}
          </Link>
        ))}
        <Link
          href="/notificaciones"
          aria-current={activa(pathname, '/notificaciones') ? 'page' : undefined}
          aria-label={avisos > 0 ? `${t('nav.notifications')} (${avisos})` : t('nav.notifications')}
          className={clase(activa(pathname, '/notificaciones'))}
          data-testid="notification-bell"
        >
          <span className="relative">
            <Icono nombre="campana" className="size-6" />
            {avisos > 0 && (
              <span
                data-testid="notification-count"
                className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-peligro px-1 text-center text-[11px] leading-4 text-white"
              >
                {avisos > 99 ? '99+' : avisos}
              </span>
            )}
          </span>
          {t('nav.notifications')}
        </Link>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setMenu(true)}
          data-testid="nav-menu"
          className={clase(enMenu)}
        >
          <Icono nombre="menu" className="size-6" />
          {t('nav.menu')}
        </button>
      </nav>

      {menu && (
        <Hoja titulo={t('nav.menuTitulo')} cerrar={t('nav.cerrar')} onClose={() => setMenu(false)}>
          <div className="overflow-hidden rounded border-[1.5px] bg-superficie">
            {enlaces.map((e) => (
              <Link
                key={e.ruta}
                href={e.ruta}
                onClick={() => setMenu(false)}
                className="flex min-h-14 w-full items-center gap-3 border-b px-4 text-left font-semibold"
              >
                <Icono nombre={e.icono} className="size-[22px]" />
                <span className="flex-1">{e.label}</span>
                <span aria-hidden="true">›</span>
              </Link>
            ))}
            <button
              type="button"
              onClick={onLogout}
              data-testid="logout"
              className="flex min-h-14 w-full items-center gap-3 px-4 text-left font-semibold text-tinta-2"
            >
              <Icono nombre="salir" className="size-[22px]" />
              {t('nav.logout')}
            </button>
          </div>
        </Hoja>
      )}
    </>
  );
}
