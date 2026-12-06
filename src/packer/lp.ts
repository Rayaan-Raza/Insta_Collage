import { simplexMax } from './simplex';
import type { Rect, Relations } from './types';

/**
 * Stage 2: with the arrangement fixed (who is left of / above whom), choose
 * every photo's position and size by linear programming.
 *
 * Variables per photo i: x, y, w, h (all ≥ 0), plus the common size S.
 *   no overlap   x_i + w_i ≤ x_j  (i left of j),   y_i + h_i ≤ y_j  (i above j)
 *   in canvas    x_i + w_i ≤ W,   y_i + h_i ≤ H
 *   no rotation, crop ≤ c:   a_i(1−c)·h_i ≤ w_i ≤ a_i/(1−c)·h_i
 *   size flex ≤ f:  S(1−f) ≤ s_i ≤ S(1+f),  s_i = (w_i/√a_i + h_i·√a_i)/2 ≈ √area
 * Objective: maximise S + mean(s_i), with a tiny pull towards the top-left so
 * photos pack tightly instead of floating.
 */
export function solveLayout(
  aspects: number[],
  rel: Relations,
  W: number,
  H: number,
  flex: number,
  crop: number,
): Rect[] | null {
  const n = aspects.length;
  const N = 4 * n + 1;
  const S = 4 * n;
  const X = (i: number) => 4 * i;
  const Y = (i: number) => 4 * i + 1;
  const Wv = (i: number) => 4 * i + 2;
  const Hv = (i: number) => 4 * i + 3;

  const A: number[][] = [];
  const b: number[] = [];
  const row = (entries: Array<[number, number]>, rhs: number) => {
    const r = new Array(N).fill(0);
    for (const [k, v] of entries) r[k] += v;
    A.push(r);
    b.push(rhs);
  };

  for (const [i, j] of rel.left) row([[X(i), 1], [Wv(i), 1], [X(j), -1]], 0);
  for (const [i, j] of rel.above) row([[Y(i), 1], [Hv(i), 1], [Y(j), -1]], 0);

  const keep = 1 - crop;
  for (let i = 0; i < n; i++) {
    const a = aspects[i];
    const ra = Math.sqrt(a);
    row([[X(i), 1], [Wv(i), 1]], W);
    row([[Y(i), 1], [Hv(i), 1]], H);
    row([[Hv(i), a * keep], [Wv(i), -1]], 0);
    row([[Wv(i), 1], [Hv(i), -a / keep]], 0);
    // s_i = w/(2√a) + h·√a/2
    row([[S, 1 - flex], [Wv(i), -0.5 / ra], [Hv(i), -0.5 * ra]], 0);
    row([[Wv(i), 0.5 / ra], [Hv(i), 0.5 * ra], [S, -(1 + flex)]], 0);
  }

  const c = new Array(N).fill(0);
  c[S] = 1;
  for (let i = 0; i < n; i++) {
    const ra = Math.sqrt(aspects[i]);
    c[Wv(i)] += 0.5 / ra / n;
    c[Hv(i)] += (0.5 * ra) / n;
    c[X(i)] -= 1e-4;
    c[Y(i)] -= 1e-4;
  }

  const sol = simplexMax(A, b, c);
  if (!sol) return null;
  const v = sol.x;
  return aspects.map((_, i) => ({ x: v[X(i)], y: v[Y(i)], w: v[Wv(i)], h: v[Hv(i)] }));
}
