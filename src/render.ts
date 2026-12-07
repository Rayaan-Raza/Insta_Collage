import type { Rect } from './packer';
import type { Photo } from './images';

/** Instagram output sizes. Post is 4:5, the tallest shape a feed post keeps uncropped. */
export const FORMATS = {
  story: { label: 'Story', ratio: '9:16', width: 1080, height: 1920 },
  post: { label: 'Post', ratio: '4:5', width: 1080, height: 1350 },
  square: { label: 'Square', ratio: '1:1', width: 1080, height: 1080 },
} as const;

export type FormatId = keyof typeof FORMATS;

export interface Size {
  width: number;
  height: number;
}

/** The collage's empty space is true black, as asked; the UI itself uses ink #111. */
export const COLLAGE_BG = '#000000';

/** A photo with where it goes, in output pixels. */
export interface Placed {
  photo: Photo;
  rect: Rect;
}

/**
 * Draw the collage into `ctx`, whose drawing area is `scale` × the output size.
 * Black background; photos are centre-cropped into their rects when the
 * crop slider changed their shape. Edges are snapped to whole pixels with
 * monotone rounding, so neighbours touch without overlapping or leaving seams.
 */
export function drawCollage(ctx: CanvasRenderingContext2D, placed: Placed[], size: Size, scale: number) {
  const w = Math.round(size.width * scale);
  const h = Math.round(size.height * scale);
  ctx.save();
  ctx.fillStyle = COLLAGE_BG;
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  for (const { photo, rect } of placed) {
    const x0 = Math.round(rect.x * scale);
    const y0 = Math.round(rect.y * scale);
    const x1 = Math.round((rect.x + rect.w) * scale);
    const y1 = Math.round((rect.y + rect.h) * scale);
    const dw = x1 - x0;
    const dh = y1 - y0;
    if (dw <= 0 || dh <= 0) continue;

    // Centre crop (object-fit: cover).
    const target = rect.w / rect.h;
    let sw = photo.width;
    let sh = photo.height;
    if (photo.aspect > target) sw = sh * target;
    else sh = sw / target;
    const sx = (photo.width - sw) / 2;
    const sy = (photo.height - sh) / 2;
    ctx.drawImage(photo.source, sx, sy, sw, sh, x0, y0, dw, dh);
  }
  ctx.restore();
}

/** Render at full resolution and encode as JPEG. */
export function exportJpeg(placed: Placed[], size: Size): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = size.width;
  c.height = size.height;
  drawCollage(c.getContext('2d')!, placed, size, 1);
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the image.'))), 'image/jpeg', 0.92),
  );
}
