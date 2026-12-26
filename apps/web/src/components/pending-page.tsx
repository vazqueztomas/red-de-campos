import { getTranslations } from 'next-intl/server';
import { ROUTES, type RouteName } from '@/lib/routes';

/** Pantalla "pendiente": cada tarea de la Fase 8 reemplaza la página que le toca. */
export async function PendingPage({ route }: { route: RouteName }) {
  const t = await getTranslations('common');
  const def = ROUTES[route];
  return (
    <main className="p-6" data-testid={`pending-${route}`}>
      <h1 className="text-2xl leading-tight">{t('pending')}</h1>
      <p className="mt-2 text-sm text-tinta-2">
        {def.pattern} — {t('pendingBody', { task: def.task })}
      </p>
    </main>
  );
}
