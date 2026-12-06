export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PackOptions {
  /** Canvas width in px. */
  width: number;
  /** Canvas height in px. */
  height: number;
  /** Size flex 0..0.15: each photo's linear size may differ from the common size by ±flex. */
  flex: number;
  /** Crop 0..0.15: each photo's aspect may be trimmed by up to this fraction of one side. */
  crop: number;
  /** Seed for the randomised search; a new seed gives a different layout. */
  seed: number;
  /** Annealing work budget (iterations per restart). */
  iterations?: number;
  /** Number of annealing restarts. */
  restarts?: number;
  /** Optional wall-clock cap in ms. */
  timeMs?: number;
}

export interface PackResult {
  /** One rect per input aspect, same order, in canvas px. */
  rects: Rect[];
  /** Fraction of the canvas covered by photos, 0..1. */
  coverage: number;
}

/** Pairwise separation: `left` pairs [i, j] mean i is left of j; `above` pairs mean i is above j. */
export interface Relations {
  left: Array<[number, number]>;
  above: Array<[number, number]>;
}
