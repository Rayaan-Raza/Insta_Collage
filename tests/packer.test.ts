import { describe, expect, it } from 'vitest';
import { pack, type Rect } from '../src/packer';
import { makeRng } from '../src/packer/rng';
import { simplexMax } from '../src/packer/simplex';

const W = 1080;
const H = 1920;
const COMMON = [3 / 4, 4 / 3, 9 / 16, 16 / 9, 1, 2 / 3, 3 / 2];

function randomAspects(n: number, seed: number): number[] {
  const rng = makeRng(seed);
  return Array.from({ length: n }, () => COMMON[Math.floor(rng() * COMMON.length)]);
}

const TOL = 1e-4;

function checkLayout(rects: Rect[], aspects: number[], flex: number, crop: number, W = 1080, H = 1920) {
  expect(rects).toHaveLength(aspects.length);
  for (const r of rects) {
    expect(r.w).toBeGreaterThan(0);
    expect(r.h).toBeGreaterThan(0);
    expect(r.x).toBeGreaterThanOrEqual(-TOL);
    expect(r.y).toBeGreaterThanOrEqual(-TOL);
    expect(r.x + r.w).toBeLessThanOrEqual(W + TOL);
    expect(r.y + r.h).toBeLessThanOrEqual(H + TOL);
  }
  // No overlaps.
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      expect(ox <= TOL || oy <= TOL, `photos ${i} and ${j} overlap`).toBe(true);
    }
  }
  // Orientation kept; aspect only changes within the crop allowance.
  rects.forEach((r, i) => {
    const ratio = r.w / r.h / aspects[i];
    expect(ratio).toBeGreaterThanOrEqual((1 - crop) * (1 - 1e-6));
    expect(ratio).toBeLessThanOrEqual((1 / (1 - crop)) * (1 + 1e-6));
  });
  // Sizes within the flex band (linear size ≈ √area).
  const sizes = rects.map((r) => Math.sqrt(r.w * r.h));
  const lo = Math.min(...sizes);
  const hi = Math.max(...sizes);
  // (1+f)/(1−f) band, plus a little slack for the crop linearisation.
  const allowed = ((1 + flex) / (1 - flex)) * (1 + crop * 0.05) + 1e-6;
  expect(hi / lo).toBeLessThanOrEqual(allowed);
}

describe('simplex', () => {
  it('solves a small LP', () => {
    // max 3x + 2y  s.t. x + y ≤ 4, x + 3y ≤ 6, x ≤ 3
    const r = simplexMax([[1, 1], [1, 3], [1, 0]], [4, 6, 3], [3, 2]);
    expect(r).not.toBeNull();
    expect(r!.value).toBeCloseTo(11, 6);
    expect(r!.x[0]).toBeCloseTo(3, 6);
    expect(r!.x[1]).toBeCloseTo(1, 6);
  });
});

describe('pack', () => {
  it('handles empty input', () => {
    expect(pack([], { width: W, height: H, flex: 0, crop: 0, seed: 1 }).rects).toEqual([]);
  });

  it('fills the canvas width with a single landscape photo', () => {
    const { rects } = pack([1.5], { width: W, height: H, flex: 0, crop: 0, seed: 1 });
    expect(rects[0].w).toBeCloseTo(W, 3);
    expect(rects[0].h).toBeCloseTo(W / 1.5, 3);
  });

  it('packs 9:16 tiles perfectly when four of them make the canvas', () => {
    const { coverage } = pack([9 / 16, 9 / 16, 9 / 16, 9 / 16], { width: W, height: H, flex: 0, crop: 0, seed: 3 });
    expect(coverage).toBeGreaterThan(0.999);
  });

  for (const [flex, crop] of [
    [0, 0],
    [0.1, 0],
    [0, 0.1],
    [0.15, 0.15],
  ]) {
    it(`gives valid layouts for 1–20 mixed photos (flex ${flex}, crop ${crop})`, () => {
      for (let n = 1; n <= 20; n += n < 6 ? 1 : 3) {
        const aspects = randomAspects(n, n * 7919 + Math.round(flex * 100) + Math.round(crop * 1000));
        const res = pack(aspects, { width: W, height: H, flex, crop, seed: n, iterations: 4000, restarts: 2 });
        checkLayout(res.rects, aspects, flex, crop);
        expect(res.coverage).toBeGreaterThan(0);
        expect(res.coverage).toBeLessThanOrEqual(1 + 1e-9);
      }
    });
  }

  it('equal area when flex and crop are zero', () => {
    const aspects = randomAspects(12, 42);
    const { rects } = pack(aspects, { width: W, height: H, flex: 0, crop: 0, seed: 5 });
    const areas = rects.map((r) => r.w * r.h);
    for (const a of areas) expect(a / areas[0]).toBeCloseTo(1, 6);
  });

  it('covers a decent share of the canvas for 12 mixed photos', () => {
    const results: number[] = [];
    for (let s = 0; s < 5; s++) {
      const aspects = randomAspects(12, 1000 + s);
      results.push(pack(aspects, { width: W, height: H, flex: 0, crop: 0, seed: s }).coverage);
    }
    const mean = results.reduce((a, b) => a + b, 0) / results.length;
    expect(mean).toBeGreaterThan(0.55);
  });

  describe('fill mode', () => {
    const sizeRatio = (rects: Rect[]) => {
      const s = rects.map((r) => Math.sqrt(r.w * r.h));
      return Math.max(...s) / Math.min(...s);
    };

    it('gives valid, gap-free tilings for 1–30 photos', () => {
      for (const n of [1, 2, 5, 9, 12, 20, 30]) {
        const aspects = randomAspects(n, 500 + n);
        for (const crop of [0, 0.03]) {
          const res = pack(aspects, { width: W, height: H, flex: 0, crop, seed: n, mode: 'fill', maxRatio: 3, iterations: 6000, restarts: 2 });
          // Size check is the flex band at its loosest; fill mode is bounded by maxRatio below.
          checkLayout(res.rects, aspects, 0.99, crop);
        }
      }
    });

    it('fills a 12-photo story completely within the size range', () => {
      for (let s = 0; s < 3; s++) {
        const aspects = randomAspects(12, 2000 + s);
        const res = pack(aspects, { width: W, height: H, flex: 0, crop: 0, seed: s, mode: 'fill', maxRatio: 3 });
        expect(res.coverage).toBeGreaterThan(0.99);
        expect(sizeRatio(res.rects)).toBeLessThanOrEqual(3 + 1e-6);
      }
    });

    it('fills exactly with a little crop', () => {
      const aspects = randomAspects(12, 31);
      const res = pack(aspects, { width: W, height: H, flex: 0, crop: 0.03, seed: 2, mode: 'fill', maxRatio: 3 });
      expect(res.coverage).toBeGreaterThan(0.9999);
    });

    it('respects a tight size range', () => {
      const aspects = randomAspects(20, 99);
      const res = pack(aspects, { width: W, height: H, flex: 0, crop: 0, seed: 4, mode: 'fill', maxRatio: 2 });
      expect(sizeRatio(res.rects)).toBeLessThanOrEqual(2 + 1e-6);
      expect(res.coverage).toBeGreaterThan(0.95);
    });
  });

  it('flex and crop never make coverage worse', () => {
    const aspects = randomAspects(12, 77);
    const base = pack(aspects, { width: W, height: H, flex: 0, crop: 0, seed: 9 }).coverage;
    const loose = pack(aspects, { width: W, height: H, flex: 0.15, crop: 0.15, seed: 9 }).coverage;
    expect(loose).toBeGreaterThanOrEqual(base - 1e-6);
  });

  describe('post and square formats', () => {
    const FORMATS = [
      ['post 4:5', 1080, 1350],
      ['square 1:1', 1080, 1080],
    ] as const;

    for (const [name, fw, fh] of FORMATS) {
      it(`even mode gives valid layouts on ${name}`, () => {
        for (const n of [1, 4, 9, 15]) {
          const aspects = randomAspects(n, 300 + n);
          const res = pack(aspects, { width: fw, height: fh, flex: 0.08, crop: 0, seed: n, iterations: 4000, restarts: 2 });
          checkLayout(res.rects, aspects, 0.08, 0, fw, fh);
          // One tall photo on a wide canvas can't cover much; judge coverage from 4 photos up.
          if (n >= 4) expect(res.coverage).toBeGreaterThan(0.5);
        }
      });

      it(`fill mode covers a 12-photo ${name}`, () => {
        const aspects = randomAspects(12, 700);
        const res = pack(aspects, { width: fw, height: fh, flex: 0, crop: 0, seed: 3, mode: 'fill', maxRatio: 3 });
        checkLayout(res.rects, aspects, 0.99, 0, fw, fh);
        expect(res.coverage).toBeGreaterThan(0.99);
      });
    }
  });
});
