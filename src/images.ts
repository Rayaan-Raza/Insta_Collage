/** Longest side kept after decoding; enough for a 1080×1920 export, small enough for phone memory. */
const MAX_SIDE = 1920;
const THUMB_SIDE = 240;

export interface Photo {
  id: number;
  name: string;
  /** Downscaled, orientation-corrected pixels. */
  source: HTMLCanvasElement;
  width: number;
  height: number;
  aspect: number;
  thumbUrl: string;
}

let nextId = 1;

/**
 * Decode a picked file with its EXIF orientation applied (so a portrait phone
 * photo stays portrait), downscale it, and drop the full-size original.
 */
export async function loadPhoto(file: File): Promise<Photo> {
  const decoded = await decode(file);
  const { width: w0, height: h0 } = decoded;
  if (!w0 || !h0) throw new Error('empty image');

  const k = Math.min(1, MAX_SIDE / Math.max(w0, h0));
  const source = drawScaled(decoded.image, w0, h0, Math.round(w0 * k), Math.round(h0 * k));
  decoded.release();

  const t = Math.min(1, THUMB_SIDE / Math.max(source.width, source.height));
  const thumb = drawScaled(source, source.width, source.height, Math.round(source.width * t), Math.round(source.height * t));
  const thumbUrl = await canvasUrl(thumb);

  return {
    id: nextId++,
    name: file.name,
    source,
    width: source.width,
    height: source.height,
    aspect: source.width / source.height,
    thumbUrl,
  };
}

interface Decoded {
  image: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

async function decode(file: File): Promise<Decoded> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { image: bmp, width: bmp.width, height: bmp.height, release: () => bmp.close() };
  } catch {
    // Fallback: <img> decoding (handles formats some createImageBitmap builds
    // reject, e.g. HEIC in Safari). <img> applies EXIF orientation by default.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      await img.decode();
      return {
        image: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        release: () => URL.revokeObjectURL(url),
      };
    } catch (err) {
      URL.revokeObjectURL(url);
      throw err;
    }
  }
}

function drawScaled(src: CanvasImageSource, sw: number, sh: number, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, sw, sh, 0, 0, c.width, c.height);
  return c;
}

function canvasUrl(c: HTMLCanvasElement): Promise<string> {
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(URL.createObjectURL(b)) : reject(new Error('thumbnail failed'))), 'image/jpeg', 0.8),
  );
}

export function releasePhoto(p: Photo) {
  URL.revokeObjectURL(p.thumbUrl);
  p.source.width = 0;
  p.source.height = 0;
}
