import { makeRng, randInt, shuffled } from './rng';
import { Schedule } from './schedule';
import { evaluate, ranks, type SeqPair } from './sequencePair';

export interface AnnealOptions {
  seed: number;
  iterations: number;
  restarts: number;
  /** Keep this many distinct best arrangements for the LP stage. */
  keep: number;
  deadline?: number;
}

export interface Candidate {
  sp: SeqPair;
  scale: number;
}

/**
 * Simulated annealing over sequence pairs. The score is the largest uniform
 * scale at which equal-area photos fit the canvas (bigger photos = less black).
 */
export function anneal(aspects: number[], W: number, H: number, opt: AnnealOptions): Candidate[] {
  const n = aspects.length;
  const uw = Float64Array.from(aspects, (a) => Math.sqrt(a));
  const uh = Float64Array.from(aspects, (a) => 1 / Math.sqrt(a));
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const rng = makeRng(opt.seed);
  const ids = aspects.map((_, i) => i);

  const best = new Map<string, Candidate>();
  const offer = (sp: SeqPair, scale: number) => {
    const key = sp.pos.join(',') + '|' + sp.neg.join(',');
    if (best.has(key)) return;
    if (best.size < opt.keep) {
      best.set(key, { sp: { pos: sp.pos.slice(), neg: sp.neg.slice() }, scale });
      return;
    }
    let worstKey = '';
    let worst = Infinity;
    for (const [k, c] of best) if (c.scale < worst) [worst, worstKey] = [c.scale, k];
    if (scale > worst) {
      best.delete(worstKey);
      best.set(key, { sp: { pos: sp.pos.slice(), neg: sp.neg.slice() }, scale });
    }
  };

  const score = (sp: SeqPair) => evaluate(sp, uw, uh, W, H, ranks(sp.pos), x, y);

  const clock = new Schedule(opt.restarts, opt.iterations, opt.deadline);
  for (let r = 0; r < opt.restarts; r++) {
    const cur: SeqPair = { pos: shuffled(ids, rng), neg: shuffled(ids, rng) };
    let curScore = score(cur);
    offer(cur, curScore);
    if (n < 2) break;

    const T0 = 0.08;
    const T1 = 0.0005;
    clock.startRestart(r);
    for (let it = 0; it < opt.iterations; it++) {
      const progress = clock.progress(it);
      if (progress >= 1) break;
      const T = T0 * Math.pow(T1 / T0, progress);
      const move = randInt(rng, 4);
      const i = randInt(rng, n);
      let j = randInt(rng, n - 1);
      if (j >= i) j++;
      const undo = applyMove(cur, move, i, j);
      const s = score(cur);
      const d = Math.log(s) - Math.log(curScore);
      if (d >= 0 || rng() < Math.exp(d / T)) {
        curScore = s;
        if (d > 1e-9 || progress > 0.7) offer(cur, s);
      } else {
        undo();
      }
    }
    offer(cur, curScore);
  }
  return [...best.values()].sort((a, b) => b.scale - a.scale);
}

function swap(arr: number[], i: number, j: number) {
  const t = arr[i];
  arr[i] = arr[j];
  arr[j] = t;
}

/** Apply a random neighbourhood move in place and return a function that undoes it. */
function applyMove(sp: SeqPair, move: number, i: number, j: number): () => void {
  switch (move) {
    case 0: // swap two slots in pos
      swap(sp.pos, i, j);
      return () => swap(sp.pos, i, j);
    case 1: // swap two slots in neg
      swap(sp.neg, i, j);
      return () => swap(sp.neg, i, j);
    case 2: {
      // swap two photos in both sequences (they trade places)
      const a = sp.pos[i];
      const b = sp.pos[j];
      const ni = sp.neg.indexOf(a);
      const nj = sp.neg.indexOf(b);
      swap(sp.pos, i, j);
      swap(sp.neg, ni, nj);
      return () => {
        swap(sp.pos, i, j);
        swap(sp.neg, ni, nj);
      };
    }
    default: {
      // move one photo to another slot in neg
      const v = sp.neg.splice(i, 1)[0];
      sp.neg.splice(j, 0, v);
      return () => {
        sp.neg.splice(j, 1);
        sp.neg.splice(i, 0, v);
      };
    }
  }
}
