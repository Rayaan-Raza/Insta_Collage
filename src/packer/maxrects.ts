import type { Rect } from './types';

export type Heuristic = 'bssf' | 'baf' | 'bl';

const EPS = 1e-7;

/**
 * MaxRects bin packer (Jukka Jylänki, "A Thousand Ways to Pack the Bin").
 * Places rectangles one by one, never rotating them. Returns positions in input
 * order, or null if some rectangle does not fit.
 */
export function maxRectsPack(
  sizes: Array<{ w: number; h: number }>,
  order: number[],
  binW: number,
  binH: number,
  heuristic: Heuristic,
): Rect[] | null {
  let free: Rect[] = [{ x: 0, y: 0, w: binW, h: binH }];
  const placed: Rect[] = new Array(sizes.length);

  for (const idx of order) {
    const { w, h } = sizes[idx];
    let best: Rect | null = null;
    let s1 = Infinity;
    let s2 = Infinity;

    for (const f of free) {
      if (w > f.w + EPS || h > f.h + EPS) continue;
      let a: number;
      let b: number;
      if (heuristic === 'bssf') {
        const lw = f.w - w;
        const lh = f.h - h;
        a = Math.min(lw, lh);
        b = Math.max(lw, lh);
      } else if (heuristic === 'baf') {
        a = f.w * f.h - w * h;
        b = Math.min(f.w - w, f.h - h);
      } else {
        a = f.y + h;
        b = f.x;
      }
      if (a < s1 - EPS || (Math.abs(a - s1) <= EPS && b < s2)) {
        s1 = a;
        s2 = b;
        best = { x: f.x, y: f.y, w, h };
      }
    }
    if (!best) return null;
    placed[idx] = best;
    free = splitFree(free, best);
  }
  return placed;
}

function splitFree(free: Rect[], used: Rect): Rect[] {
  const out: Rect[] = [];
  for (const f of free) {
    if (
      used.x >= f.x + f.w - EPS ||
      used.x + used.w <= f.x + EPS ||
      used.y >= f.y + f.h - EPS ||
      used.y + used.h <= f.y + EPS
    ) {
      out.push(f);
      continue;
    }
    if (used.x > f.x + EPS) out.push({ x: f.x, y: f.y, w: used.x - f.x, h: f.h });
    if (used.x + used.w < f.x + f.w - EPS)
      out.push({ x: used.x + used.w, y: f.y, w: f.x + f.w - (used.x + used.w), h: f.h });
    if (used.y > f.y + EPS) out.push({ x: f.x, y: f.y, w: f.w, h: used.y - f.y });
    if (used.y + used.h < f.y + f.h - EPS)
      out.push({ x: f.x, y: used.y + used.h, w: f.w, h: f.y + f.h - (used.y + used.h) });
  }
  // Drop free rects fully contained in another one.
  return out.filter(
    (a, i) =>
      !out.some(
        (b, j) =>
          j !== i &&
          a.x >= b.x - EPS &&
          a.y >= b.y - EPS &&
          a.x + a.w <= b.x + b.w + EPS &&
          a.y + a.h <= b.y + b.h + EPS &&
          // keep the first of two identical rects
          !(j > i && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h),
      ),
  );
}
