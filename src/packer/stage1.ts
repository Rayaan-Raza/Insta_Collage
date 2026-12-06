import { maxRectsPack, type Heuristic } from './maxrects';
import { makeRng, shuffled } from './rng';
import type { Rect } from './types';

/**
 * Stage 1: every photo gets the same area A (w = √(A·a), h = √(A/a)).
 * Binary-search the largest A for which MaxRects finds a placement.
 */
export function equalAreaMaxRects(
  aspects: number[],
  W: number,
  H: number,
  seed: number,
): Rect[] | null {
  const n = aspects.length;
  if (n === 0) return [];
  const rng = makeRng(seed ^ 0x9e3779b9);
  const ids = aspects.map((_, i) => i);

  const orders: number[][] = [
    ids.slice().sort((a, b) => 1 / aspects[b] - 1 / aspects[a]), // tallest first
    ids.slice().sort((a, b) => aspects[b] - aspects[a]), // widest first
    ids.slice().sort((a, b) => Math.max(aspects[b], 1 / aspects[b]) - Math.max(aspects[a], 1 / aspects[a])),
  ];
  for (let k = 0; k < 24; k++) orders.push(shuffled(ids, rng));
  const heuristics: Heuristic[] = ['bssf', 'baf', 'bl'];

  const tryArea = (A: number): Rect[] | null => {
    const sizes = aspects.map((a) => ({ w: Math.sqrt(A * a), h: Math.sqrt(A / a) }));
    for (const order of orders) {
      for (const hz of heuristics) {
        const r = maxRectsPack(sizes, order, W, H, hz);
        if (r) return r;
      }
    }
    return null;
  };

  // Upper bound: total area, and each photo must fit the canvas on its own.
  let hi = (W * H) / n;
  for (const a of aspects) hi = Math.min(hi, (W * W) / a, H * H * a);
  let lo = 0;
  let best: Rect[] | null = null;
  for (let it = 0; it < 22; it++) {
    const mid = (lo + hi) / 2;
    const r = tryArea(mid);
    if (r) {
      lo = mid;
      best = r;
    } else {
      hi = mid;
    }
  }
  return best;
}
