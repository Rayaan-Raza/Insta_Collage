import type { Rect, Relations } from './types';

/**
 * Sequence pair (Murata et al.): two permutations of the photos.
 * For photos i, j:
 *   i before j in both            -> i is left of j
 *   i after j in `pos`, before in `neg` -> i is above j
 * Every pair gets exactly one relation, so any sequence pair is overlap-free.
 */
export interface SeqPair {
  pos: number[];
  neg: number[];
}

export function ranks(perm: number[]): Int32Array {
  const r = new Int32Array(perm.length);
  perm.forEach((v, i) => (r[v] = i));
  return r;
}

/**
 * Pack the sequence pair with unit-area photos (w = √a, h = 1/√a) and return
 * the largest uniform scale that fits the canvas, plus the unit positions.
 * O(n²) longest-path evaluation; this is the inner loop of the annealer.
 */
export function evaluate(
  sp: SeqPair,
  uw: Float64Array,
  uh: Float64Array,
  W: number,
  H: number,
  rp: Int32Array,
  x: Float64Array,
  y: Float64Array,
): number {
  const n = sp.neg.length;
  let spanX = 0;
  let spanY = 0;
  for (let k = 0; k < n; k++) {
    const b = sp.neg[k];
    let bx = 0;
    let by = 0;
    const rb = rp[b];
    for (let m = 0; m < k; m++) {
      const a = sp.neg[m];
      if (rp[a] < rb) {
        const e = x[a] + uw[a];
        if (e > bx) bx = e;
      } else {
        const e = y[a] + uh[a];
        if (e > by) by = e;
      }
    }
    x[b] = bx;
    y[b] = by;
    if (bx + uw[b] > spanX) spanX = bx + uw[b];
    if (by + uh[b] > spanY) spanY = by + uh[b];
  }
  return Math.min(W / spanX, H / spanY);
}

export function seqPairRelations(sp: SeqPair): Relations {
  const n = sp.pos.length;
  const rp = ranks(sp.pos);
  const rn = ranks(sp.neg);
  const left: Array<[number, number]> = [];
  const above: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j || rn[i] > rn[j]) continue;
      if (rp[i] < rp[j]) left.push([i, j]);
      else above.push([i, j]);
    }
  }
  return reduceRelations({ left, above }, n);
}

/** Separation relations read off an existing overlap-free layout. */
export function layoutRelations(rects: Rect[]): Relations {
  const n = rects.length;
  const left: Array<[number, number]> = [];
  const above: Array<[number, number]> = [];
  const tol = 1e-6;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = rects[i];
      const b = rects[j];
      // Gap along each axis (negative means the projections overlap).
      const gx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
      const gy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
      if (gx >= -tol && (gx >= gy || gy < -tol)) {
        if (a.x < b.x) left.push([i, j]);
        else left.push([j, i]);
      } else {
        if (a.y < b.y) above.push([i, j]);
        else above.push([j, i]);
      }
    }
  }
  return reduceRelations({ left, above }, n);
}

/** Drop relations implied by transitivity (i→k→j implies i→j); keeps the LP small. */
function reduceRelations(rel: Relations, n: number): Relations {
  return { left: transitiveReduction(rel.left, n), above: transitiveReduction(rel.above, n) };
}

function transitiveReduction(edges: Array<[number, number]>, n: number): Array<[number, number]> {
  const adj: boolean[][] = Array.from({ length: n }, () => new Array(n).fill(false));
  for (const [i, j] of edges) adj[i][j] = true;
  return edges.filter(([i, j]) => {
    for (let k = 0; k < n; k++) if (k !== i && k !== j && adj[i][k] && adj[k][j]) return false;
    return true;
  });
}
