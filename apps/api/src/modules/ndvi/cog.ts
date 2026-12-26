import { fromUrl } from 'geotiff';
import type { Grilla } from './calc';

export interface BboxUtm {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface RasterReader {
  /** Recorta el GeoTIFF (COG) a la caja en UTM; null si la caja no toca la imagen. */
  leer(url: string, caja: BboxUtm): Promise<Grilla | null>;
}

/** Lector de COG por rangos HTTP: solo baja los bloques que cubren el lote. */
export const lectorCog: RasterReader = {
  async leer(url, caja) {
    const tiff = await fromUrl(url);
    const img = await tiff.getImage();
    const [ox, oy] = img.getOrigin();
    const [rx, ry] = img.getResolution(); // ry es negativo
    if (!ox || !oy || !rx || !ry) return null;
    const col0 = Math.max(0, Math.floor((caja.minX - ox) / rx));
    const col1 = Math.min(img.getWidth(), Math.ceil((caja.maxX - ox) / rx));
    const row0 = Math.max(0, Math.floor((caja.maxY - oy) / ry));
    const row1 = Math.min(img.getHeight(), Math.ceil((caja.minY - oy) / ry));
    if (col1 <= col0 || row1 <= row0) return null;
    const bandas = await img.readRasters({ window: [col0, row0, col1, row1], samples: [0] });
    const data = (Array.isArray(bandas) ? bandas[0] : bandas) as unknown as ArrayLike<number>;
    return {
      data,
      width: col1 - col0,
      height: row1 - row0,
      x0: ox + col0 * rx,
      y0: oy + row0 * ry,
      res: rx,
    };
  },
};
