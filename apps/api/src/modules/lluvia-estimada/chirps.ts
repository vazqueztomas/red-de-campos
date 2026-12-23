import type { ClimaFuente } from '@campos/shared/clima';

export const CHIRPS_FUENTE: ClimaFuente = {
  nombre: 'CHIRPS v3 (UCSB Climate Hazards Center)',
  url: 'https://www.chc.ucsb.edu/data/chirps3',
  licencia: 'CC0',
  resolucion: '0,05° (unos 5 km)',
};

const BASE = 'https://data.chc.ucsb.edu/products/CHIRPS/v3.0/daily/prelim/sat';
/** Los GeoTIFF diarios cubren 180°O–180°E y 60°N–60°S con píxeles de 0,05°. */
const W = 7200;
const H = 2400;
const STEP = 0.05000000074505806;

/** Píxel de la grilla de CHIRPS que contiene el punto, con su centro. */
export function pixelDe(lat: number, lng: number) {
  const col = Math.min(W - 1, Math.max(0, Math.floor((lng + 180) / STEP)));
  const row = Math.min(H - 1, Math.max(0, Math.floor((60 - lat) / STEP)));
  return {
    row,
    col,
    lat: Math.round((60 - (row + 0.5) * STEP) * 1e3) / 1e3,
    lng: Math.round((-180 + (col + 0.5) * STEP) * 1e3) / 1e3,
  };
}

export function chirpsUrl(fecha: string): string {
  const [y, m, d] = fecha.split('-');
  return `${BASE}/${y}/chirps-v3.0.prelim.${y}.${m}.${d}.tif`;
}

/** Descomprime una tira TIFF LZW (códigos de 9 a 12 bits, MSB primero, "early change"). */
export function lzwDecode(input: Uint8Array, expected: number): Uint8Array {
  const out = new Uint8Array(expected);
  let o = 0;
  let bitBuf = 0;
  let bitCnt = 0;
  let pos = 0;
  let width = 9;
  // Tabla como (prefijo, byte, largo): se reconstruye cada cadena hacia atrás.
  const prefix = new Int32Array(4096);
  const suffix = new Uint8Array(4096);
  const length = new Uint16Array(4096);
  let next = 258;
  const reset = () => {
    next = 258;
    width = 9;
  };
  for (let i = 0; i < 256; i++) {
    prefix[i] = -1;
    suffix[i] = i;
    length[i] = 1;
  }
  const read = (): number => {
    while (bitCnt < width) {
      if (pos >= input.length) return 257;
      bitBuf = ((bitBuf << 8) | input[pos++]) >>> 0;
      bitCnt += 8;
    }
    bitCnt -= width;
    const code = (bitBuf >>> bitCnt) & ((1 << width) - 1);
    bitBuf &= (1 << bitCnt) - 1;
    return code;
  };
  const write = (code: number): number => {
    const len = length[code];
    let p = o + len - 1;
    let c = code;
    while (c !== -1) {
      if (p < expected) out[p] = suffix[c];
      p--;
      c = prefix[c];
    }
    const first = out[o];
    o += len;
    return first;
  };
  let prev = -1;
  while (o < expected) {
    const code = read();
    if (code === 257) break;
    if (code === 256) {
      reset();
      prev = -1;
      continue;
    }
    if (prev === -1) {
      if (code > 255) throw new Error('LZW inválido');
      write(code);
      prev = code;
      continue;
    }
    let first: number;
    if (code < next) {
      first = write(code);
    } else {
      // Caso KwKwK: la cadena es la anterior + su primer byte.
      const start = o;
      write(prev);
      first = out[start];
      if (o < expected) out[o] = first;
      o += 1;
    }
    if (next < 4096) {
      prefix[next] = prev;
      suffix[next] = first;
      length[next] = length[prev] + 1;
      next++;
      if (next + 1 > (1 << width) - 1 && width < 12) width++;
    }
    prev = code;
  }
  return out;
}

export interface IndiceTira {
  offsets: number[];
  counts: number[];
}

type Fetch = typeof fetch;

async function rango(doFetch: Fetch, url: string, range: string): Promise<Uint8Array | null> {
  for (let intento = 1; ; intento++) {
    const res = await doFetch(url, {
      headers: { Range: `bytes=${range}` },
      signal: AbortSignal.timeout(25_000),
    });
    if (res.status === 404) return null;
    // El servidor limita los pedidos seguidos (429): se espera y se reintenta.
    if (res.status === 429 && intento < 4) {
      await new Promise((r) => setTimeout(r, 3_000 * intento));
      continue;
    }
    if (res.status !== 206) {
      throw new Error(
        res.status === 200
          ? 'CHIRPS no admite pedidos por rango'
          : `CHIRPS respondió ${res.status}`,
      );
    }
    return new Uint8Array(await res.arrayBuffer());
  }
}

/** Lee del IFD de un TIFF little-endian los offsets y largos de las tiras (una por fila). */
export async function leerIndice(doFetch: Fetch, url: string): Promise<IndiceTira | null> {
  const head = await rango(doFetch, url, '0-7');
  if (!head) return null;
  const hv = new DataView(head.buffer, head.byteOffset, head.byteLength);
  if (hv.getUint16(0, true) !== 0x4949 || hv.getUint16(2, true) !== 42) {
    throw new Error('CHIRPS: formato TIFF inesperado');
  }
  const ifd = hv.getUint32(4, true);
  const tail = await rango(doFetch, url, `${ifd}-`);
  if (!tail) return null;
  const v = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  const n = v.getUint16(0, true);
  const arrays: Record<number, number[]> = {};
  for (let k = 0; k < n; k++) {
    const e = 2 + 12 * k;
    const tag = v.getUint16(e, true);
    if (tag !== 273 && tag !== 279) continue;
    const type = v.getUint16(e + 2, true);
    const count = v.getUint32(e + 4, true);
    const size = type === 3 ? 2 : 4;
    const valOff = e + 8;
    let at = valOff;
    if (count * size > 4) {
      const abs = v.getUint32(valOff, true);
      at = abs - ifd;
      if (at < 0 || at + count * size > tail.byteLength) {
        throw new Error('CHIRPS: índice de tiras fuera del tramo leído');
      }
    }
    const list: number[] = [];
    for (let i = 0; i < count; i++) {
      list.push(size === 2 ? v.getUint16(at + 2 * i, true) : v.getUint32(at + 4 * i, true));
    }
    arrays[tag] = list;
  }
  if (!arrays[273] || !arrays[279]) throw new Error('CHIRPS: faltan las tiras del TIFF');
  return { offsets: arrays[273], counts: arrays[279] };
}

/** mm del día en el píxel (float32, una tira por fila). Valores negativos (sin dato) → null. */
export async function leerPunto(
  doFetch: Fetch,
  fecha: string,
  row: number,
  col: number,
  indice?: IndiceTira,
): Promise<number | null> {
  const url = chirpsUrl(fecha);
  const idx = indice ?? (await leerIndice(doFetch, url));
  if (!idx) return null;
  const off = idx.offsets[row];
  const cnt = idx.counts[row];
  const comp = await rango(doFetch, url, `${off}-${off + cnt - 1}`);
  if (!comp) return null;
  const fila = lzwDecode(comp, W * 4);
  const mm = new DataView(fila.buffer).getFloat32(col * 4, true);
  return Number.isFinite(mm) && mm >= 0 && mm < 1000 ? Math.round(mm * 10) / 10 : null;
}

/** CHIRPS preliminar llega con ~1 semana de demora: no se pide lo más reciente. */
export const CHIRPS_DEMORA_DIAS = 7;
