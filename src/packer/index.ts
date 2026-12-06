import { anneal } from './anneal';
import { packFill } from './fill';
import { solveLayout } from './lp';
import { evaluate, layoutRelations, ranks, seqPairRelations } from './sequencePair';
import { equalAreaMaxRects } from './stage1';
import type { PackOptions, PackResult, Rect } from './types';

export type { PackOptions, PackResult, Rect } from './types';

/**
 * Pack photos (given by aspect ratio w/h) onto a W×H canvas without rotating
 * them, at (nearly) equal size, as large as possible. Black fills the rest.
 *
 *  1. MaxRects + binary search on the common area  → a guaranteed-valid layout.
 *  2. Simulated annealing over sequence pairs        → better arrangements.
 *  3. LP per arrangement applies size flex and crop  → final sizes and positions.
 *  4. The best result is centred on the canvas.
 */
export function pack(aspects: number[], opt: PackOptions): PackResult {
  const { width: W, height: H } = opt;
  const n = aspects.length;
  if (n === 0) return { rects: [], coverage: 0 };

  const deadline = opt.timeMs ? performance.now() + opt.timeMs : undefined;

  if (opt.mode === 'fill') {
    return packFill(aspects, {
      width: W,
      height: H,
      crop: clamp(opt.crop, 0, 0.5),
      maxRatio: Math.max(1, opt.maxRatio ?? 3),
      seed: opt.seed,
      iterations: opt.iterations,
      restarts: opt.restarts,
      deadline,
    });
  }

  const flex = clamp(opt.flex, 0, 0.5);
  const crop = clamp(opt.crop, 0, 0.5);
  const useLP = flex > 1e-6 || crop > 1e-6;

  const candidates: Rect[][] = [];

  // Stage 1: MaxRects baseline (equal area).
  const base = equalAreaMaxRects(aspects, W, H, opt.seed);
  if (base) candidates.push(base);

  // Stage 2: annealing over sequence pairs (equal-area score).
  const found = anneal(aspects, W, H, {
    seed: opt.seed,
    iterations: opt.iterations ?? defaultIterations(n),
    restarts: opt.restarts ?? 4,
    keep: useLP ? (n > 20 ? 3 : 6) : 1,
    // Leave part of the time budget for the LP stage.
    deadline: deadline && useLP ? deadline - (opt.timeMs ?? 0) * 0.35 : deadline,
  });
  const uw = Float64Array.from(aspects, (a) => Math.sqrt(a));
  const uh = Float64Array.from(aspects, (a) => 1 / Math.sqrt(a));
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (const c of found) {
    const s = evaluate(c.sp, uw, uh, W, H, ranks(c.sp.pos), x, y);
    candidates.push(aspects.map((_, i) => ({ x: x[i] * s, y: y[i] * s, w: uw[i] * s, h: uh[i] * s })));
  }

  // Stage 3: LP refinement for size flex / crop.
  if (useLP) {
    const refined: Rect[][] = [];
    for (let k = 0; k < found.length; k++) {
      if (k > 0 && deadline && performance.now() > deadline) break;
      const r = solveLayout(aspects, seqPairRelations(found[k].sp), W, H, flex, crop);
      if (r) refined.push(r);
    }
    if (base && !(deadline && performance.now() > deadline)) {
      const r = solveLayout(aspects, layoutRelations(base), W, H, flex, crop);
      if (r) refined.push(r);
    }
    candidates.push(...refined);
  }

  let best = candidates[0];
  let bestCov = -1;
  for (const c of candidates) {
    const cov = coverage(c, W, H);
    if (cov > bestCov + 1e-9) {
      bestCov = cov;
      best = c;
    }
  }
  const rects = centre(best, W, H);
  return { rects, coverage: coverage(rects, W, H) };
}

function defaultIterations(n: number): number {
  return Math.round(Math.min(60000, 3000 * n));
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 0));
}

export function coverage(rects: Rect[], W: number, H: number): number {
  let a = 0;
  for (const r of rects) a += r.w * r.h;
  return a / (W * H);
}

/** Move the layout so its bounding box sits in the middle of the canvas. */
function centre(rects: Rect[], W: number, H: number): Rect[] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.w);
    maxY = Math.max(maxY, r.y + r.h);
  }
  const dx = (W - (maxX - minX)) / 2 - minX;
  const dy = (H - (maxY - minY)) / 2 - minY;
  return rects.map((r) => ({ x: r.x + dx, y: r.y + dy, w: r.w, h: r.h }));
}
