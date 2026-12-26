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

/** Prepara el borrador para publicarlo: nombre de la marca y sin el aviso interno de borrador. */
export function prepareLegal(source: string): string {
  return source
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((l) => !l.startsWith('>'))
    .join('\n')
    .replace(/Red de Campos/g, 'Tranquera');
}

export async function LegalPage({ doc, testId }: { doc: LegalDoc; testId: string }) {
  const t = await getTranslations('auth.legal');
  const source = await readLegalDoc(doc);
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-6" data-testid={testId}>
      <div className="rounded border-[1.5px] border-linea-fuerte bg-superficie p-5 sm:p-8">
        {source ? (
          <Markdown source={prepareLegal(source)} />
        ) : (
          <p role="status">{t('placeholder')}</p>
        )}
      </div>
    </main>
  );
}
