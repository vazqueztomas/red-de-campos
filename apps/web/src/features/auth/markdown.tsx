import { Fragment } from 'react';

/** Renderizador mínimo de markdown (títulos, párrafos, listas, negrita, links) sin HTML crudo. */
const LEGAL_LINKS: Record<string, string> = {
  './terminos-y-condiciones.md': '/terminos',
  './politica-de-privacidad.md': '/privacidad',
};

function inline(text: string, keyPrefix: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\[COMPLETAR:\s*([^\]]*)\]|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\)/g;
  let last = 0;
  let i = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) out.push(<strong key={`${keyPrefix}${i}`}>{m[1]}</strong>);
    else if (m[2] !== undefined)
      out.push(
        <span
          key={`${keyPrefix}${i}`}
          className="text-sm text-tierra/60"
          title={`A definir: ${(m[2] as string).trim()}`}
        >
          (a definir)
        </span>,
      );
    else if (m[3] !== undefined) out.push(<em key={`${keyPrefix}${i}`}>{m[3]}</em>);
    else {
      const href = LEGAL_LINKS[m[5] as string] ?? (m[5] as string);
      const safe = /^(\/|https?:|mailto:)/.test(href) ? href : '#';
      out.push(
        <a key={`${keyPrefix}${i}`} href={safe} className="text-cultivo underline">
          {m[4]}
        </a>,
      );
    }
    last = m.index + m[0].length;
    i++;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ source }: { source: string }) {
  const blocks: React.ReactNode[] = [];
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  let para: string[] = [];
  let list: string[] = [];
  let key = 0;
  const flush = () => {
    if (para.length) {
      blocks.push(
        <p key={key++} className="my-3 text-lg leading-relaxed">
          {inline(para.join(' '), `p${key}`)}
        </p>,
      );
      para = [];
    }
    if (list.length) {
      const k = key++;
      blocks.push(
        <ul key={k} className="my-3 list-disc pl-6 text-lg leading-relaxed">
          {list.map((l, j) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: lista estática
            <li key={j}>{inline(l, `l${k}-${j}`)}</li>
          ))}
        </ul>,
      );
      list = [];
    }
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (!line.trim()) flush();
    else if (h) {
      flush();
      const level = (h[1] as string).length;
      const cls = level === 1 ? 'text-3xl' : 'mt-8 border-t border-linea pt-5 text-xl';
      blocks.push(
        level === 1 ? (
          <h1 key={key++} className={cls}>
            {inline(h[2] as string, `h${key}`)}
          </h1>
        ) : (
          <h2 key={key++} className={cls}>
            {inline(h[2] as string, `h${key}`)}
          </h2>
        ),
      );
    } else if (/^[-*]\s+/.test(line)) {
      if (para.length) flush();
      list.push(line.replace(/^[-*]\s+/, ''));
    } else if (line.startsWith('>')) {
      if (list.length) flush();
      para.push(line.replace(/^>\s?/, ''));
    } else {
      if (list.length) flush();
      para.push(line.trim());
    }
  }
  flush();
  return (
    <>
      {blocks.map((b, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: bloques estáticos
        <Fragment key={i}>{b}</Fragment>
      ))}
    </>
  );
}
