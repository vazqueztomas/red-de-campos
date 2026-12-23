import type {} from 'vitest';

/** Codificador LZW de TIFF (MSB primero, "early change"), solo para probar el decodificador. */
export function lzwEncode(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  let buf = 0;
  let bits = 0;
  let width = 9;
  const put = (code: number) => {
    buf = (buf << width) | code;
    bits += width;
    while (bits >= 8) {
      out.push((buf >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
    buf &= (1 << bits) - 1;
  };
  let table = new Map<string, number>();
  let next = 258;
  put(256);
  let w = '';
  for (const b of data) {
    const wc = w + String.fromCharCode(b);
    if (wc.length === 1 || table.has(wc)) {
      w = wc;
      continue;
    }
    put(w.length === 1 ? w.charCodeAt(0) : (table.get(w) as number));
    table.set(wc, next++);
    if (next > (1 << width) - 1 && width < 12) width++;
    if (next >= 4094) {
      put(256);
      table = new Map();
      next = 258;
      width = 9;
    }
    w = String.fromCharCode(b);
  }
  if (w) put(w.length === 1 ? w.charCodeAt(0) : (table.get(w) as number));
  put(257);
  if (bits > 0) out.push((buf << (8 - bits)) & 0xff);
  return Uint8Array.from(out);
}

const W = 7200;
const H = 2400;

/** TIFF mínimo como el de CHIRPS: float32, una tira LZW por fila; solo se rellenan `celdas`. */
export function fakeTiff(celdas: Array<{ row: number; col: number; mm: number }>): Uint8Array {
  const filas = new Map<number, Float32Array>();
  for (const c of celdas) {
    const f = filas.get(c.row) ?? new Float32Array(W);
    f[c.col] = c.mm;
    filas.set(c.row, f);
  }
  const comp = new Map(
    [...filas].map(([r, f]) => [r, lzwEncode(new Uint8Array(f.buffer))] as const),
  );
  let pos = 8;
  const offs = new Map<number, number>();
  for (const [r, c] of comp) {
    offs.set(r, pos);
    pos += c.length;
  }
  const ifdOff = pos;
  const ifd = new DataView(new ArrayBuffer(2 + 24 + 4 + H * 8));
  ifd.setUint16(0, 2, true);
  const arraysAt = ifdOff + 2 + 24 + 4;
  const entry = (k: number, tag: number, valueAt: number) => {
    ifd.setUint16(2 + 12 * k, tag, true);
    ifd.setUint16(4 + 12 * k, 4, true);
    ifd.setUint32(6 + 12 * k, H, true);
    ifd.setUint32(10 + 12 * k, valueAt, true);
  };
  entry(0, 273, arraysAt);
  entry(1, 279, arraysAt + H * 4);
  const base = 2 + 24 + 4;
  for (const [r, c] of comp) {
    ifd.setUint32(base + 4 * r, offs.get(r)!, true);
    ifd.setUint32(base + H * 4 + 4 * r, c.length, true);
  }
  const file = new Uint8Array(ifdOff + ifd.byteLength);
  file.set([0x49, 0x49, 42, 0], 0);
  new DataView(file.buffer).setUint32(4, ifdOff, true);
  for (const [r, c] of comp) file.set(c, offs.get(r)!);
  file.set(new Uint8Array(ifd.buffer), ifdOff);
  return file;
}

/** `fetch` que sirve un archivo con soporte de `Range`. */
export function fetchConRango(files: Record<string, Uint8Array>): typeof fetch {
  return (async (url: string | URL, init?: RequestInit) => {
    const file = files[String(url)];
    if (!file) return new Response('', { status: 404 });
    const range = ((init?.headers ?? {}) as Record<string, string>).Range?.replace('bytes=', '');
    if (!range) return new Response(file as unknown as BodyInit, { status: 200 });
    const [a, b] = range.split('-');
    return new Response(
      file.slice(Number(a), b === '' ? undefined : Number(b) + 1) as unknown as BodyInit,
      {
        status: 206,
      },
    );
  }) as unknown as typeof fetch;
}
