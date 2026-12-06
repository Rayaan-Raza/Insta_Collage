/**
 * Annealing progress for each restart, from 0 (hot) to 1 (done).
 *
 * Without a deadline it is it / iterations. With one, the remaining time is
 * split evenly between the remaining restarts and progress follows whichever
 * runs out first. On a slow phone every restart still cools down fully
 * instead of being cut off while hot.
 */
export class Schedule {
  private start = 0;
  private budget = Infinity;
  private last = 0;

  constructor(
    private readonly restarts: number,
    private readonly iterations: number,
    private readonly deadline?: number,
  ) {}

  startRestart(r: number) {
    this.start = performance.now();
    this.last = 0;
    this.budget = this.deadline ? Math.max(1, (this.deadline - this.start) / (this.restarts - r)) : Infinity;
  }

  progress(it: number): number {
    const byIter = it / this.iterations;
    if (!this.deadline) return byIter;
    // Reading the clock every iteration is costly; refresh every 256.
    if ((it & 255) === 0) this.last = (performance.now() - this.start) / this.budget;
    return Math.max(byIter, this.last);
  }
}
