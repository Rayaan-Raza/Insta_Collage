/**
 * Dense primal simplex for   maximise c·x   s.t.  A x ≤ b,  x ≥ 0,  with b ≥ 0.
 *
 * Because b ≥ 0, x = 0 is feasible and the slack basis is a valid start, so no
 * phase-one is needed. The collage LP is built so this always holds.
 * Uses Dantzig's rule, switching to Bland's rule after a run of degenerate
 * pivots to rule out cycling.
 */
export function simplexMax(
  A: number[][],
  b: number[],
  c: number[],
  maxPivots = 20000,
): { x: number[]; value: number } | null {
  const m = A.length;
  const n = c.length;
  const cols = n + m + 1; // vars, slacks, rhs
  const rhs = n + m;
  const T: Float64Array[] = [];
  for (let i = 0; i < m; i++) {
    if (b[i] < 0) throw new Error('simplexMax requires b >= 0');
    const row = new Float64Array(cols);
    for (let j = 0; j < n; j++) row[j] = A[i][j];
    row[n + i] = 1;
    row[rhs] = b[i];
    T.push(row);
  }
  // Objective row holds reduced costs (−c for maximisation).
  const z = new Float64Array(cols);
  for (let j = 0; j < n; j++) z[j] = -c[j];
  const basis = new Int32Array(m);
  for (let i = 0; i < m; i++) basis[i] = n + i;

  const EPS = 1e-9;
  let degenerateRun = 0;
  const nz: number[] = [];
  for (let pivots = 0; pivots < maxPivots; pivots++) {
    const bland = degenerateRun > 50;
    let enter = -1;
    let most = -EPS;
    for (let j = 0; j < rhs; j++) {
      if (z[j] < most) {
        enter = j;
        if (bland) break;
        most = z[j];
      }
    }
    if (enter < 0) {
      const x = new Array(n).fill(0);
      for (let i = 0; i < m; i++) if (basis[i] < n) x[basis[i]] = T[i][rhs];
      return { x, value: z[rhs] };
    }

    let leave = -1;
    let bestRatio = Infinity;
    for (let i = 0; i < m; i++) {
      const a = T[i][enter];
      if (a > EPS) {
        const r = T[i][rhs] / a;
        if (r < bestRatio - EPS || (Math.abs(r - bestRatio) <= EPS && basis[i] < basis[leave])) {
          bestRatio = r;
          leave = i;
        }
      }
    }
    if (leave < 0) return null; // unbounded (cannot happen for the collage LP)
    degenerateRun = bestRatio <= EPS ? degenerateRun + 1 : 0;

    const pr = T[leave];
    const pv = pr[enter];
    // The tableau stays sparse; only touch the pivot row's non-zero columns.
    nz.length = 0;
    for (let j = 0; j < cols; j++) {
      if (pr[j] !== 0) {
        pr[j] /= pv;
        nz.push(j);
      }
    }
    for (let i = 0; i < m; i++) {
      if (i === leave) continue;
      const row = T[i];
      const f = row[enter];
      if (f !== 0) for (const j of nz) row[j] -= f * pr[j];
    }
    const fz = z[enter];
    if (fz !== 0) for (const j of nz) z[j] -= fz * pr[j];
    basis[leave] = enter;
  }
  return null;
}
