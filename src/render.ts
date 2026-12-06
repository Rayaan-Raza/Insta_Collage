import type { Rect } from './packer';
import type { Photo } from './images';

export const STORY_W = 1080;
export const STORY_H = 1920;
/** The collage's empty space is true black, as asked; the UI itself uses ink #111. */
export const COLLAGE_BG = '#000000';

/** A photo with where it goes, in story pixels (1080×1920). */
export interface Placed {
  photo: Photo;
  rect: Rect;
}

/**
 * Draw the collage into `ctx`, whose drawing area is `scale` × the story size.
 * Black background; photos are centre-cropped into their rects when the
 * crop slider changed their shape. Edges are snapped to whole pixels with
 * monotone rounding, so neighbours touch without overlapping or leaving seams.
 */
export function drawCollage(ctx: CanvasRenderingContext2D, placed: Placed[], scale: number) {
  const w = Math.round(STORY_W * scale);
  const h = Math.round(STORY_H * scale);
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

/** Render the full-resolution story and encode it as JPEG. */
export function exportJpeg(placed: Placed[]): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = STORY_W;
  c.height = STORY_H;
  drawCollage(c.getContext('2d')!, placed, 1);
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the image.'))), 'image/jpeg', 0.92),
  );
}
