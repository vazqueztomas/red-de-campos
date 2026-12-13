/** Lado mayor máximo (px) de las fotos de novedades. */
export const MAX_FOTO_PX = 1600;
const QUALITY = 0.82;

/** Tamaño final manteniendo la proporción y sin agrandar. */
export function fitWithin(w: number, h: number, max: number = MAX_FOTO_PX) {
  const scale = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; w: number; h: number }> {
  if (typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(file);
    return { source: bmp, w: bmp.width, h: bmp.height };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { source: img, w: img.naturalWidth, h: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Reduce la foto a ≤ 1600 px de lado mayor y la reexporta como JPEG con canvas. */
export async function compressImage(file: Blob, max: number = MAX_FOTO_PX): Promise<Blob> {
  const { source, w, h } = await decode(file);
  const { width, height } = fitWithin(w, h, max);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas_unavailable');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  if ('close' in source && typeof source.close === 'function') source.close();
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('compress_failed'))),
      'image/jpeg',
      QUALITY,
    );
  });
}
