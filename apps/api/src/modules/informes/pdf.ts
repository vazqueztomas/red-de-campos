import { PDFDocument, type PDFFont, type PDFPage, rgb, StandardFonts } from 'pdf-lib';
import type { InformeData } from './data';

const W = 595.28;
const H = 841.89;
const M = 48;
const BOTTOM = 56;
const VERDE = rgb(0.18, 0.37, 0.24);
const GRIS = rgb(0.4, 0.4, 0.4);
const LINEA = rgb(0.85, 0.85, 0.85);
const NEGRO = rgb(0.1, 0.1, 0.1);

/** Filas de detalle por tabla en el PDF; el CSV trae todo. */
const MAX_DETALLE = 150;

const EXTRA_WIN_ANSI = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');

/** Helvetica usa WinAnsi: lo que no entra (emojis, etc.) se reemplaza para no romper el PDF. */
export function limpiar(s: string): string {
  let out = '';
  for (const ch of s.replace(/\r\n?/g, '\n').replace(/\t/g, ' ')) {
    const c = ch.codePointAt(0)!;
    if (ch === '\n' || (c >= 32 && c <= 126) || (c >= 160 && c <= 255) || EXTRA_WIN_ANSI.has(ch)) {
      out += ch;
    } else if (c > 126) out += '?';
  }
  return out;
}

const fechaCorta = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};
const num = (n: number | null, dec = 1) =>
  n === null ? '-' : n.toLocaleString('es-AR', { maximumFractionDigits: dec });

class Pagina {
  page!: PDFPage;
  y = 0;
  constructor(
    readonly pdf: PDFDocument,
    readonly font: PDFFont,
    readonly bold: PDFFont,
  ) {
    this.nueva();
  }

  nueva() {
    this.page = this.pdf.addPage([W, H]);
    this.y = H - M;
  }

  asegurar(alto: number) {
    if (this.y - alto < BOTTOM) this.nueva();
  }

  envolver(texto: string, size: number, ancho: number, font = this.font): string[] {
    const lines: string[] = [];
    for (const parr of limpiar(texto).split('\n')) {
      let cur = '';
      for (const word of parr.split(' ')) {
        let w = word;
        // Palabras más largas que el ancho (URLs): se cortan.
        while (font.widthOfTextAtSize(w, size) > ancho && w.length > 1) {
          let n = w.length - 1;
          while (n > 1 && font.widthOfTextAtSize(w.slice(0, n), size) > ancho) n--;
          if (cur) {
            lines.push(cur);
            cur = '';
          }
          lines.push(w.slice(0, n));
          w = w.slice(n);
        }
        const probe = cur ? `${cur} ${w}` : w;
        if (font.widthOfTextAtSize(probe, size) <= ancho) cur = probe;
        else {
          if (cur) lines.push(cur);
          cur = w;
        }
      }
      lines.push(cur);
    }
    return lines;
  }

  texto(
    t: string,
    opts: {
      size?: number;
      bold?: boolean;
      color?: ReturnType<typeof rgb>;
      x?: number;
      ancho?: number;
    } = {},
  ) {
    const size = opts.size ?? 10;
    const font = opts.bold ? this.bold : this.font;
    const x = opts.x ?? M;
    for (const l of this.envolver(t, size, opts.ancho ?? W - M - x, font)) {
      this.asegurar(size + 4);
      this.y -= size + 2;
      this.page.drawText(l, { x, y: this.y, size, font, color: opts.color ?? NEGRO });
    }
    this.y -= 2;
  }

  titulo(t: string) {
    this.asegurar(50);
    this.y -= 14;
    this.texto(t, { size: 14, bold: true, color: VERDE });
    this.page.drawLine({
      start: { x: M, y: this.y - 2 },
      end: { x: W - M, y: this.y - 2 },
      thickness: 1,
      color: VERDE,
    });
    this.y -= 6;
  }

  subtitulo(t: string) {
    this.asegurar(30);
    this.y -= 6;
    this.texto(t, { size: 11, bold: true });
  }

  /** Tabla simple: `cols` con ancho relativo; las celdas largas se parten en varias líneas. */
  tabla(
    cols: { titulo: string; peso: number; derecha?: boolean }[],
    filas: (string | number | null)[][],
  ) {
    const total = cols.reduce((n, c) => n + c.peso, 0);
    const anchos = cols.map((c) => ((W - 2 * M) * c.peso) / total);
    const size = 8.5;
    const cabecera = () => {
      this.asegurar(22);
      this.y -= 12;
      let x = M;
      cols.forEach((c, i) => {
        const w = anchos[i]!;
        const t = limpiar(c.titulo);
        const tx = c.derecha ? x + w - 4 - this.bold.widthOfTextAtSize(t, size) : x + 2;
        this.page.drawText(t, { x: tx, y: this.y, size, font: this.bold, color: GRIS });
        x += w;
      });
      this.y -= 4;
      this.page.drawLine({
        start: { x: M, y: this.y },
        end: { x: W - M, y: this.y },
        thickness: 0.7,
        color: GRIS,
      });
    };
    cabecera();
    for (const fila of filas) {
      const celdas = fila.map((v, i) =>
        this.envolver(v === null || v === '' ? '-' : String(v), size, anchos[i]! - 6),
      );
      const lineas = Math.max(...celdas.map((c) => c.length));
      const alto = lineas * (size + 2) + 4;
      if (this.y - alto < BOTTOM) {
        this.nueva();
        cabecera();
      }
      let x = M;
      celdas.forEach((c, i) => {
        c.forEach((l, j) => {
          const w = anchos[i]!;
          const tx = cols[i]!.derecha ? x + w - 4 - this.font.widthOfTextAtSize(l, size) : x + 2;
          this.page.drawText(l, {
            x: tx,
            y: this.y - 10 - j * (size + 2),
            size,
            font: this.font,
            color: NEGRO,
          });
        });
        x += anchos[i]!;
      });
      this.y -= alto;
      this.page.drawLine({
        start: { x: M, y: this.y },
        end: { x: W - M, y: this.y },
        thickness: 0.4,
        color: LINEA,
      });
    }
    this.y -= 4;
  }

  /** Barras de mm por mes. */
  barras(items: { etiqueta: string; valor: number }[]) {
    const alto = 90;
    this.asegurar(alto + 30);
    const max = Math.max(1, ...items.map((i) => i.valor));
    const base = this.y - alto;
    const ancho = (W - 2 * M) / items.length;
    items.forEach((it, i) => {
      const h = (it.valor / max) * (alto - 20);
      const x = M + i * ancho + ancho * 0.15;
      this.page.drawRectangle({
        x,
        y: base + 12,
        width: ancho * 0.7,
        height: Math.max(h, it.valor > 0 ? 0.8 : 0),
        color: VERDE,
      });
      const v = limpiar(num(it.valor, 0));
      this.page.drawText(v, {
        x: x + (ancho * 0.7 - this.font.widthOfTextAtSize(v, 7)) / 2,
        y: base + 14 + h,
        size: 7,
        font: this.font,
        color: GRIS,
      });
      const e = limpiar(it.etiqueta);
      this.page.drawText(e, {
        x: x + (ancho * 0.7 - this.font.widthOfTextAtSize(e, 6.5)) / 2,
        y: base,
        size: 6.5,
        font: this.font,
        color: GRIS,
      });
    });
    this.page.drawLine({
      start: { x: M, y: base + 11 },
      end: { x: W - M, y: base + 11 },
      thickness: 0.5,
      color: GRIS,
    });
    this.y = base - 6;
  }
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const etiquetaMes = (p: string) => `${MESES[Number(p.slice(5, 7)) - 1]} ${p.slice(2, 4)}`;

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** Un valor por día del período (para el resumen semanal), con 0 donde no hay carga. */
function porDia(d: InformeData, pluviometro: string): { etiqueta: string; valor: number }[] {
  const out: { etiqueta: string; valor: number }[] = [];
  const cur = new Date(`${d.periodo.desde}T00:00:00Z`);
  const fin = new Date(`${d.periodo.hasta}T00:00:00Z`);
  while (cur <= fin && out.length < 31) {
    const f = cur.toISOString().slice(0, 10);
    const mm = (d.lluvias?.filas ?? [])
      .filter((r) => r.fecha === f && r.pluviometro === pluviometro)
      .reduce((a, r) => a + r.mm, 0);
    out.push({
      etiqueta: `${DIAS[cur.getUTCDay()]} ${f.slice(8)}`,
      valor: Math.round(mm * 10) / 10,
    });
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

export interface InformePdfOpts {
  /** Resumen de una semana: barras por día en vez de por mes, y otro título. */
  semanal?: boolean;
}

export async function informePdf(d: InformeData, opts: InformePdfOpts = {}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const p = new Pagina(pdf, font, bold);
  pdf.setTitle(limpiar(`${opts.semanal ? 'Resumen semanal' : 'Informe'} de ${d.campo.nombre}`));
  pdf.setProducer('Tranquera');
  pdf.setCreator('Tranquera');

  // Portada
  p.y -= 6;
  p.texto('TRANQUERA · BETA', { size: 9, bold: true, color: VERDE });
  p.y -= 10;
  p.texto(`${opts.semanal ? 'Resumen semanal de' : 'Informe del campo'} ${d.campo.nombre}`, {
    size: 22,
    bold: true,
  });
  if (d.esDemo)
    p.texto('DEMO: datos de ejemplo, sin valor real', {
      size: 11,
      bold: true,
      color: rgb(0.7, 0.2, 0.1),
    });
  p.y -= 6;
  const donde = [d.campo.localidad, d.campo.partido, d.campo.provincia, d.campo.pais]
    .filter(Boolean)
    .join(', ');
  const periodoTxt = `${fechaCorta(d.periodo.desde)} al ${fechaCorta(d.periodo.hasta)}${d.periodo.campana ? ` (campaña ${d.periodo.campana})` : ''}`;
  for (const [k, v] of [
    ['Ubicación', donde],
    ['Superficie', `${num(d.campo.superficieHa, 0)} ha`],
    ['Responsable', d.campo.responsable],
    ['Período', periodoTxt],
    ['Emitido el', fechaCorta(d.emitidoAt)],
    ['Emitido por', d.emitidoPor],
  ] as const) {
    if (!v) continue;
    p.texto(`${k}: ${v}`, { size: 10.5 });
  }

  if (d.lluvias) {
    p.titulo('Lluvias');
    if (d.lluvias.series.length === 0)
      p.texto('Sin lluvias cargadas en el período.', { color: GRIS });
    for (const s of d.lluvias.series) {
      p.subtitulo(`${s.pluviometro}: ${num(s.totalMm)} mm en ${s.dias} días con lluvia`);
      p.barras(
        opts.semanal
          ? porDia(d, s.pluviometro)
          : s.meses.map((m) => ({ etiqueta: etiquetaMes(m.periodo), valor: m.mm })),
      );
      if (!opts.semanal)
        p.tabla(
          [
            { titulo: 'Mes', peso: 2 },
            { titulo: 'mm', peso: 1, derecha: true },
            { titulo: 'Días con lluvia', peso: 1, derecha: true },
          ],
          s.meses
            .filter((m) => m.dias > 0 || m.mm > 0)
            .map((m) => [etiquetaMes(m.periodo), num(m.mm), m.dias]),
        );
    }
    if (d.lluvias.filas.length) {
      p.subtitulo('Detalle de lluvias');
      p.tabla(
        [
          { titulo: 'Fecha', peso: 2 },
          { titulo: 'Pluviómetro', peso: 3 },
          { titulo: 'mm', peso: 1, derecha: true },
          { titulo: 'Nota', peso: 5 },
        ],
        d.lluvias.filas
          .slice(0, MAX_DETALLE)
          .map((r) => [fechaCorta(r.fecha), r.pluviometro, num(r.mm), r.nota]),
      );
      if (d.lluvias.filas.length > MAX_DETALLE)
        p.texto(
          `Se muestran ${MAX_DETALLE} de ${d.lluvias.filas.length} registros; el CSV trae todos.`,
          { size: 8.5, color: GRIS },
        );
    }
  }

  if (d.cultivos) {
    p.titulo('Cultivos');
    if (d.cultivos.filas.length === 0)
      p.texto('Sin cultivos cargados en el período.', { color: GRIS });
    else
      p.tabla(
        [
          { titulo: 'Campaña', peso: 2 },
          { titulo: 'Lote', peso: 3 },
          { titulo: 'Cultivo', peso: 3 },
          { titulo: 'Siembra', peso: 2 },
          { titulo: 'Cosecha', peso: 2 },
          { titulo: 'Rinde kg/ha', peso: 2, derecha: true },
        ],
        d.cultivos.filas.map((c) => [
          c.campana,
          c.lote,
          c.cultivo,
          c.siembra ? fechaCorta(c.siembra) : null,
          c.cosecha ? fechaCorta(c.cosecha) : null,
          c.rindeKgHa === null ? null : num(c.rindeKgHa, 0),
        ]),
      );
    if (d.cultivos.lotes.some((l) => l.tipoSuelo || l.serieSuelo || l.aptitud)) {
      p.subtitulo('Lotes');
      p.tabla(
        [
          { titulo: 'Lote', peso: 3 },
          { titulo: 'ha', peso: 1, derecha: true },
          { titulo: 'Tipo de suelo', peso: 3 },
          { titulo: 'Serie', peso: 3 },
          { titulo: 'Aptitud', peso: 2 },
        ],
        d.cultivos.lotes.map((l) => [
          l.lote,
          l.superficieHa === null ? null : num(l.superficieHa),
          l.tipoSuelo,
          l.serieSuelo,
          l.aptitud,
        ]),
      );
    }
  }

  if (d.suelo) {
    p.titulo('Suelo');
    if (d.suelo.filas.length === 0)
      p.texto('Sin análisis de suelo en el período.', { color: GRIS });
    else
      p.tabla(
        [
          { titulo: 'Fecha', peso: 2 },
          { titulo: 'Lote', peso: 3 },
          { titulo: 'Prof.', peso: 2 },
          { titulo: 'pH', peso: 1, derecha: true },
          { titulo: 'MO %', peso: 1, derecha: true },
          { titulo: 'P ppm', peso: 1, derecha: true },
          { titulo: 'N-NO3 ppm', peso: 1.5, derecha: true },
          { titulo: 'Laboratorio / otros', peso: 4 },
        ],
        d.suelo.filas.map((a) => [
          fechaCorta(a.fecha),
          a.lote,
          a.profundidad,
          num(a.ph, 2),
          num(a.moPct, 2),
          num(a.pPpm, 2),
          num(a.nNitratosPpm, 2),
          [a.laboratorio, a.otros].filter(Boolean).join(' · ') || null,
        ]),
      );
  }

  if (d.novedades) {
    p.titulo('Novedades');
    if (d.novedades.filas.length === 0) p.texto('Sin novedades en el período.', { color: GRIS });
    for (const n of d.novedades.filas.slice(0, MAX_DETALLE)) {
      p.asegurar(36);
      p.texto(`${fechaCorta(n.fecha)} · ${n.autor}${n.lote ? ` · ${n.lote}` : ''}`, {
        size: 9,
        bold: true,
        color: GRIS,
      });
      p.texto(n.texto, { size: 9.5 });
      p.y -= 3;
    }
    if (d.novedades.filas.length > MAX_DETALLE)
      p.texto(
        `Se muestran ${MAX_DETALLE} de ${d.novedades.filas.length} novedades; el CSV trae todas.`,
        { size: 8.5, color: GRIS },
      );
  }

  // Pie en todas las páginas
  const pages = pdf.getPages();
  const aviso = limpiar(
    `Datos cargados por el responsable del campo en Tranquera (beta), sin certificación. Emitido el ${fechaCorta(d.emitidoAt)}.`,
  );
  pages.forEach((pg, i) => {
    pg.drawLine({ start: { x: M, y: 40 }, end: { x: W - M, y: 40 }, thickness: 0.4, color: LINEA });
    pg.drawText(aviso, { x: M, y: 28, size: 7, font, color: GRIS });
    const n = `${i + 1} / ${pages.length}`;
    pg.drawText(n, { x: W - M - font.widthOfTextAtSize(n, 7), y: 28, size: 7, font, color: GRIS });
  });

  return pdf.save();
}
