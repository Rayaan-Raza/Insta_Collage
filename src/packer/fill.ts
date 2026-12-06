import { makeRng, randInt, shuffled } from './rng';
import { Schedule } from './schedule';
import type { PackResult, Rect } from './types';

/**
 * Fill mode: photos may have different sizes so the canvas fills completely.
 *
 * The layout is a *slicing tree*: every internal node splits its rectangle
 * into two parts, either side by side (H) or stacked (V). Photos are the
 * leaves. Given the photos' aspect ratios the tree fixes every size:
 *   side by side (same height):  a = a₁ + a₂
 *   stacked      (same width):   1/a = 1/a₁ + 1/a₂
 * so the photos tile the tree's bounding box exactly — no gaps inside. The only
 * black left is a band where the root's aspect differs from 9:16. The crop
 * slider closes that band: multiplying every photo's aspect by the same factor
 * k multiplies the root's aspect by k, so one uniform crop makes it exact.
 *
 * Trees are stored as normalised-ish Polish (postfix) expressions and searched
 * with simulated annealing (Wong & Liu moves). The cost rewards coverage and
 * penalises uneven sizes, with a hard-ish limit on largest/smallest size.
 */

const SIDE = -1; // H: side by side
const STACK = -2; // V: stacked

export interface FillOptions {
  width: number;
  height: number;
  crop: number;
  /** Largest allowed ratio between the biggest and smallest photo's side (√area), e.g. 3. */
  maxRatio: number;
  seed: number;
  iterations?: number;
  restarts?: number;
  deadline?: number;
}

interface Evaluation {
  coverage: number;
  /** Standard deviation of log size. */
  spread: number;
  /** How far (in log units) the size range exceeds the limit; 0 when within it. */
  over: number;
}

const quality = (e: Evaluation) => -40 * Math.log(e.coverage) + 0.6 * e.spread;

/**
 * Cost while annealing. The size-range penalty starts soft so the search can
 * pass through rule-breaking layouts, and tightens as it cools.
 */
const annealCost = (e: Evaluation, progress: number) => quality(e) + (20 + 600 * progress * progress) * e.over;

/** Final ranking: layouts within the size range always beat ones outside it. */
const finalCost = (e: Evaluation) => (e.over > 1e-6 ? 1e6 * (1 + e.over) : quality(e));

export function packFill(aspects: number[], opt: FillOptions): PackResult {
  const n = aspects.length;
  const W = opt.width;
  const H = opt.height;
  if (n === 0) return { rects: [], coverage: 0 };

  const ev = new Evaluator(aspects, W, H, opt.crop, opt.maxRatio);
  const rng = makeRng(opt.seed ^ 0x5bd1e995);
  const iterations = opt.iterations ?? Math.min(120000, 8000 * n);
  const restarts = opt.restarts ?? 6;

  let best: Int32Array | null = null;
  let bestCost = Infinity;

  const clock = new Schedule(restarts, iterations, opt.deadline);
  for (let r = 0; r < restarts; r++) {
    // Alternate balanced starts (close to a good fill already) with random ones.
    const cur = r % 2 === 0 ? balancedExpression(n, W / H, rng) : randomExpression(n, rng);
    let curEval = ev.evaluate(cur);
    const consider = (e: Evaluation) => {
      const f = finalCost(e);
      if (f < bestCost - 1e-12) [best, bestCost] = [cur.slice(), f];
    };
    consider(curEval);
    if (n < 2) break;

    const T0 = 0.3;
    const T1 = 0.0005;
    clock.startRestart(r);
    for (let it = 0; it < iterations; it++) {
      const progress = clock.progress(it);
      if (progress >= 1) break;
      const T = T0 * Math.pow(T1 / T0, progress);
      const undo = mutate(cur, rng);
      if (!undo) continue;
      const next = ev.evaluate(cur);
      const d = annealCost(next, progress) - annealCost(curEval, progress);
      if (d <= 0 || rng() < Math.exp(-d / T)) {
        curEval = next;
        consider(next);
      } else {
        undo();
      }
    }
  }

  const { rects, coverage } = ev.layout(best!);
  return { rects, coverage };
}

/** A random valid postfix expression: shuffled photos combined in random order. */
function randomExpression(n: number, rng: () => number): Int32Array {
  const leaves = shuffled(
    Array.from({ length: n }, (_, i) => i),
    rng,
  );
  const out: number[] = [];
  let operands = 0;
  let operators = 0;
  let li = 0;
  while (out.length < 2 * n - 1) {
    const canOperand = li < n;
    const canOperator = operands - operators >= 2;
    if (canOperand && (!canOperator || rng() < 0.55)) {
      out.push(leaves[li++]);
      operands++;
    } else {
      out.push(rng() < 0.5 ? SIDE : STACK);
      operators++;
    }
  }
  return Int32Array.from(out);
}

/**
 * A balanced tree over shuffled photos: split the photos in half and cut the
 * box across its longer side, recursively. Every photo starts near the same
 * size and the root starts near the target aspect.
 */
function balancedExpression(n: number, target: number, rng: () => number): Int32Array {
  const leaves = shuffled(
    Array.from({ length: n }, (_, i) => i),
    rng,
  );
  const out: number[] = [];
  const build = (lo: number, hi: number, aspect: number) => {
    if (hi - lo === 1) {
      out.push(leaves[lo]);
      return;
    }
    const mid = (lo + hi) >> 1;
    const tall = aspect < 1;
    // Stacking halves each twice as wide-relative; side by side halves each half as wide.
    const childAspect = tall ? aspect * 2 : aspect / 2;
    build(lo, mid, childAspect);
    build(mid, hi, childAspect);
    out.push(tall ? STACK : SIDE);
  };
  build(0, n, target);
  return Int32Array.from(out);
}

function isValid(e: Int32Array): boolean {
  let depth = 0;
  for (let i = 0; i < e.length; i++) {
    if (e[i] >= 0) depth++;
    else if (--depth < 1) return false;
  }
  return depth === 1;
}

/** Apply a random move in place; returns an undo function, or null if nothing changed. */
function mutate(e: Int32Array, rng: () => number): (() => void) | null {
  const len = e.length;
  const move = randInt(rng, 3);
  if (move === 0) {
    // Swap two photos.
    const i = randInt(rng, len);
    const j = randInt(rng, len);
    if (i === j || e[i] < 0 || e[j] < 0) return null;
    [e[i], e[j]] = [e[j], e[i]];
    return () => ([e[i], e[j]] = [e[j], e[i]]);
  }
  if (move === 1) {
    // Flip a cut: side by side <-> stacked.
    const i = randInt(rng, len);
    if (e[i] >= 0) return null;
    e[i] = e[i] === SIDE ? STACK : SIDE;
    return () => (e[i] = e[i] === SIDE ? STACK : SIDE);
  }
  // Swap an adjacent photo and cut (changes the tree's shape).
  const i = randInt(rng, len - 1);
  if ((e[i] >= 0) === (e[i + 1] >= 0)) return null;
  [e[i], e[i + 1]] = [e[i + 1], e[i]];
  if (!isValid(e)) {
    [e[i], e[i + 1]] = [e[i + 1], e[i]];
    return null;
  }
  return () => ([e[i], e[i + 1]] = [e[i + 1], e[i]]);
}

class Evaluator {
  private readonly n: number;
  private readonly asp: Float64Array; // node aspect (w/h), by position
  private readonly left: Int32Array;
  private readonly right: Int32Array;
  private readonly stack: Int32Array;
  private readonly rw: Float64Array;
  private readonly rh: Float64Array;
  private readonly target: number;
  private readonly logMaxRatio: number;
  private readonly aspects: number[];
  private readonly W: number;
  private readonly H: number;
  private readonly keep: number;

  constructor(aspects: number[], W: number, H: number, crop: number, maxRatio: number) {
    this.aspects = aspects;
    this.n = aspects.length;
    const len = 2 * this.n - 1;
    this.asp = new Float64Array(len);
    this.left = new Int32Array(len);
    this.right = new Int32Array(len);
    this.stack = new Int32Array(len);
    this.rw = new Float64Array(len);
    this.rh = new Float64Array(len);
    this.W = W;
    this.H = H;
    this.target = W / H;
    this.keep = 1 - Math.max(0, Math.min(0.5, crop));
    this.logMaxRatio = Math.log(Math.max(1, maxRatio));
  }

  /** Bottom-up aspects, then the uniform crop factor k and the fitted root size. */
  private solve(e: Int32Array): { k: number; w: number; h: number } {
    let sp = 0;
    for (let p = 0; p < e.length; p++) {
      const t = e[p];
      if (t >= 0) {
        this.asp[p] = this.aspects[t];
      } else {
        const r = this.stack[--sp];
        const l = this.stack[--sp];
        this.left[p] = l;
        this.right[p] = r;
        const al = this.asp[l];
        const ar = this.asp[r];
        this.asp[p] = t === SIDE ? al + ar : (al * ar) / (al + ar);
      }
      this.stack[sp++] = p;
    }
    const aR = this.asp[e.length - 1];
    const k = Math.min(1 / this.keep, Math.max(this.keep, this.target / aR));
    const a = aR * k;
    return a >= this.target ? { k, w: this.W, h: this.W / a } : { k, w: this.H * a, h: this.H };
  }

  /** Top-down sizes of every node, given the root size. */
  private sizes(e: Int32Array, k: number, w: number, h: number) {
    const root = e.length - 1;
    this.rw[root] = w;
    this.rh[root] = h;
    for (let p = root; p >= 0; p--) {
      if (e[p] >= 0) continue;
      const l = this.left[p];
      const r = this.right[p];
      if (e[p] === SIDE) {
        const wl = this.rh[p] * this.asp[l] * k;
        this.rw[l] = wl;
        this.rh[l] = this.rh[p];
        this.rw[r] = this.rw[p] - wl;
        this.rh[r] = this.rh[p];
      } else {
        const hl = this.rw[p] / (this.asp[l] * k);
        this.rw[l] = this.rw[p];
        this.rh[l] = hl;
        this.rw[r] = this.rw[p];
        this.rh[r] = this.rh[p] - hl;
      }
    }
  }

  evaluate(e: Int32Array): Evaluation {
    const { k, w, h } = this.solve(e);
    this.sizes(e, k, w, h);
    const coverage = (w * h) / (this.W * this.H);

    // Spread of photo sizes, measured on log √area.
    let sum = 0;
    let sum2 = 0;
    let lo = Infinity;
    let hi = -Infinity;
    for (let p = 0; p < e.length; p++) {
      if (e[p] < 0) continue;
      const s = 0.5 * Math.log(this.rw[p] * this.rh[p]);
      sum += s;
      sum2 += s * s;
      if (s < lo) lo = s;
      if (s > hi) hi = s;
    }
    const mean = sum / this.n;
    const spread = Math.sqrt(Math.max(0, sum2 / this.n - mean * mean));
    const over = Math.max(0, hi - lo - this.logMaxRatio);

    return { coverage, spread, over };
  }

  /** Final rectangles in input order, centred on the canvas. */
  layout(e: Int32Array): { rects: Rect[]; coverage: number } {
    const { k, w, h } = this.solve(e);
    this.sizes(e, k, w, h);
    const x = new Float64Array(e.length);
    const y = new Float64Array(e.length);
    const root = e.length - 1;
    x[root] = (this.W - w) / 2;
    y[root] = (this.H - h) / 2;
    const rects: Rect[] = new Array(this.n);
    for (let p = root; p >= 0; p--) {
      if (e[p] >= 0) {
        rects[e[p]] = { x: x[p], y: y[p], w: this.rw[p], h: this.rh[p] };
        continue;
      }
      const l = this.left[p];
      const r = this.right[p];
      x[l] = x[p];
      y[l] = y[p];
      if (e[p] === SIDE) {
        x[r] = x[p] + this.rw[l];
        y[r] = y[p];
      } else {
        x[r] = x[p];
        y[r] = y[p] + this.rh[l];
      }
    }
    return { rects, coverage: (w * h) / (this.W * this.H) };
  }
}
