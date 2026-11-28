// Where along a section between two TRUST reporting points each train
// describer berth step happens, learned from the trains that made it.
//
// TD has no positions, only berth names. When a train runs a section, each of
// its berth steps in between is placed by when it happened: how far along the
// run it was by then, if it ran the section's speed-up, steady running and
// braking in the time it really took. One train's place for a step is rough
// (it may have been held, or run fast and then slow); the median over the
// trains that made it is not. Kept per section and stop pattern (starting
// and ending standing or running through), as those shape where a train is
// by when.
//
// Nothing on the map uses these yet: the status scores how close a train
// would have been drawn had it been put back on each step it made.

import type { BerthStep } from './smart.ts';

/** A section run as a stop pattern: where from, where to, and whether it starts and ends standing. */
export interface PlacedLeg {
  from: string;
  to: string;
  startsStopped: boolean;
  endsStopped: boolean;
}

const VERSION = 1;

export interface BerthPlacesState {
  version: typeof VERSION;
  savedAt: number;
  /** Step key -> [last made at (ms since epoch), then places in ten-thousandths of the run, oldest first]. */
  places: Record<string, number[]>;
}

// Recent places kept per step; a berth does not move, so a few are enough.
const MAX_PLACES = 9;
// Fewer than this is too few to place a train by.
export const MIN_PLACES = 3;
// Steps no train has made for this long are forgotten (resignalling, diversions).
const FORGET_AFTER_MS = 60 * 24 * 60 * 60_000;
// The most steps kept: past it, the least recently made go first, down to
// nine tenths of it (so the sort is not done at every save).
const MAX_KEYS = 400_000;
const SCALE = 10_000;

function legKey(leg: PlacedLeg): string {
  return `${leg.from}>${leg.to}|${leg.startsStopped ? 's' : 'p'}${leg.endsStopped ? 's' : 'p'}`;
}

/** The key a berth step is learned under: the section, its stop pattern, and the step. */
export function berthKey(leg: PlacedLeg, step: Pick<BerthStep, 'area' | 'from' | 'to'>): string {
  return `${legKey(leg)}|${step.area}|${step.from}>${step.to}`;
}

export class BerthPlaces {
  #places = new Map<string, { lastAt: number; xs: number[] }>();
  #values = 0;
  #placed = 0;
  #dirty = false;

  /** Records that a train made this step `share` (0 to 1) of the way along its section. */
  add(key: string, share: number, at: number): boolean {
    if (!key || !Number.isFinite(share) || share < 0 || share > 1) return false;
    let p = this.#places.get(key);
    if (!p) {
      p = { lastAt: at, xs: [] };
      this.#places.set(key, p);
    }
    p.lastAt = Math.max(p.lastAt, at);
    p.xs.push(Math.round(share * SCALE));
    this.#values++;
    if (p.xs.length > MAX_PLACES) {
      p.xs.shift();
      this.#values--;
    }
    if (p.xs.length === MIN_PLACES) this.#placed++;
    this.#dirty = true;
    return true;
  }

  /** How far along its section (0 to 1) this step usually is, once enough trains have made it. */
  place(key: string): number | undefined {
    const xs = this.#places.get(key)?.xs;
    if (!xs || xs.length < MIN_PLACES) return undefined;
    const s = [...xs].sort((a, b) => a - b);
    const mid = s.length >> 1;
    return (s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2) / SCALE;
  }

  /** Steps seen, steps placed (enough trains), and places kept. */
  get stats(): { steps: number; placed: number; places: number } {
    return { steps: this.#places.size, placed: this.#placed, places: this.#values };
  }

  /** Whether anything was recorded since the last export. */
  get dirty(): boolean {
    return this.#dirty;
  }

  /** Everything recorded, for saving; steps not made for months, and the oldest past MAX_KEYS, are dropped first. */
  exportState(now: number): BerthPlacesState {
    for (const [key, p] of this.#places) if (now - p.lastAt > FORGET_AFTER_MS) this.#drop(key);
    if (this.#places.size > MAX_KEYS) {
      const oldest = [...this.#places].sort((a, b) => a[1].lastAt - b[1].lastAt);
      for (const [key] of oldest.slice(0, this.#places.size - Math.floor(MAX_KEYS * 0.9))) this.#drop(key);
    }
    const places: Record<string, number[]> = {};
    for (const [key, p] of this.#places) places[key] = [p.lastAt, ...p.xs];
    this.#dirty = false;
    return { version: VERSION, savedAt: now, places };
  }

  /** Brings back what exportState saved. Returns how many steps. */
  importState(state: BerthPlacesState): number {
    if (state?.version !== VERSION || !state.places || typeof state.places !== 'object') return 0;
    let n = 0;
    for (const [key, value] of Object.entries(state.places)) {
      if (!Array.isArray(value) || value.length < 2 || !value.every(Number.isFinite)) continue;
      const [lastAt, ...rest] = value;
      const xs = rest.slice(-MAX_PLACES);
      if (!xs.every((x) => x >= 0 && x <= SCALE)) continue;
      if (this.#places.has(key)) this.#drop(key);
      this.#places.set(key, { lastAt, xs });
      this.#values += xs.length;
      if (xs.length >= MIN_PLACES) this.#placed++;
      n++;
    }
    return n;
  }

  #drop(key: string): void {
    const p = this.#places.get(key);
    if (!p) return;
    this.#values -= p.xs.length;
    if (p.xs.length >= MIN_PLACES) this.#placed--;
    this.#places.delete(key);
  }
}
