import { getTranslations } from 'next-intl/server';

export default async function OfflinePage() {
  const t = await getTranslations('common');
  return (
    <main className="p-6" data-testid="offline-page">
      <h1 className="text-2xl leading-tight">{t('offline.title')}</h1>
      <p className="mt-2">{t('offline.body')}</p>
    </main>
  );
}
