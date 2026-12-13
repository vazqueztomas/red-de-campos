import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getTranslations } from 'next-intl/server';
import { Markdown } from './markdown';

export type LegalDoc = 'terminos-y-condiciones' | 'politica-de-privacidad';

/** Lee `docs/legal/<doc>.md` del repo; si no existe en el despliegue, devuelve null (placeholder). */
export async function readLegalDoc(doc: LegalDoc): Promise<string | null> {
  const candidates = [
    path.join(process.cwd(), '..', '..', 'docs', 'legal', `${doc}.md`),
    path.join(process.cwd(), 'docs', 'legal', `${doc}.md`),
  ];
  for (const p of candidates) {
    try {
      return await readFile(/* turbopackIgnore: true */ p, 'utf8');
    } catch {}
  }
  return null;
}

export async function LegalPage({ doc, testId }: { doc: LegalDoc; testId: string }) {
  const t = await getTranslations('auth.legal');
  const source = await readLegalDoc(doc);
  return (
    <main className="mx-auto max-w-2xl p-6" data-testid={testId}>
      {source ? <Markdown source={source} /> : <p role="status">{t('placeholder')}</p>}
    </main>
  );
}
