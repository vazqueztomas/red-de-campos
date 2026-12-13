// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { compressImage } from './image-compress';

afterEach(() => vi.unstubAllGlobals());

describe('compressImage', () => {
  it('reduce a ≤ 1600 px y exporta JPEG', async () => {
    const close = vi.fn();
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockResolvedValue({ width: 4000, height: 3000, close }),
    );
    const drawImage = vi.fn();
    const ctx = { fillRect: vi.fn(), drawImage, fillStyle: '' };
    const canvas = document.createElement('canvas');
    const toBlob = vi.fn((cb: (b: Blob | null) => void, type?: string) =>
      cb(new Blob(['x'], { type })),
    );
    canvas.getContext = vi.fn().mockReturnValue(ctx) as never;
    canvas.toBlob = toBlob as never;
    vi.spyOn(document, 'createElement').mockReturnValueOnce(canvas);

    const out = await compressImage(new Blob(['grande'], { type: 'image/png' }));

    expect(canvas.width).toBe(1600);
    expect(canvas.height).toBe(1200);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1600, 1200);
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', expect.any(Number));
    expect(out.type).toBe('image/jpeg');
    expect(close).toHaveBeenCalled();
  });

  it('falla si el canvas no produce blob', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 10, height: 10 }));
    const canvas = document.createElement('canvas');
    canvas.getContext = vi.fn().mockReturnValue({ fillRect: vi.fn(), drawImage: vi.fn() }) as never;
    canvas.toBlob = ((cb: (b: Blob | null) => void) => cb(null)) as never;
    vi.spyOn(document, 'createElement').mockReturnValueOnce(canvas);
    await expect(compressImage(new Blob(['x']))).rejects.toThrow('compress_failed');
  });
});
