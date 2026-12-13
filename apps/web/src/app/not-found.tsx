import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

export default async function NotFound() {
  const t = await getTranslations('common.notFound');
  return (
    <main className="mx-auto max-w-2xl p-6" data-testid="not-found">
      <h1 className="text-2xl">{t('title')}</h1>
      <p className="mt-2 text-tinta-2">{t('body')}</p>
      <Link
        href="/"
        className="mt-6 flex min-h-14 items-center justify-center rounded bg-cultivo px-4 font-bold text-white"
      >
        {t('home')}
      </Link>
    </main>
  );
}
