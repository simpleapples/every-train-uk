// Where along a section a train is at a moment of its run, and when it gets
// to a given place: the same speed-up, steady running and braking the map
// draws runs with (public/motion.js, shared with the browser so the two agree).

import type { Motion } from './motion.ts';

interface Plan { T: number; d: number }
interface TrainMotionApi {
  plan(lengthM: number, runS: number, motion: Motion): Plan;
  onPlan(p: Plan, t: number): { s: number; v: number };
  at(p: Plan, t: number): { s: number; v: number };
}

// @ts-expect-error -- a plain browser script: no types, it sets globalThis.TrainMotion.
await import('../../public/motion.js');
const TM = (globalThis as unknown as { TrainMotion: TrainMotionApi }).TrainMotion;

/** How far along (0 to 1) a run of `lengthM` taking `runMs` is `tMs` after it started, as planned. */
export function shareAt(lengthM: number, runMs: number, motion: Motion, tMs: number): number {
  if (!(lengthM > 0) || !(runMs > 0)) return 0;
  const s = TM.onPlan(TM.plan(lengthM, runMs / 1000, motion), tMs / 1000).s / lengthM;
  return Math.min(1, Math.max(0, s));
}

/**
 * How far along (0 to 1) the map draws that run `tMs` after it started: as
 * planned, but easing off over its last moments rather than reaching the end
 * before a report says it has.
 */
export function drawnShareAt(lengthM: number, runMs: number, motion: Motion, tMs: number): number {
  if (!(lengthM > 0) || !(runMs > 0)) return 0;
  const s = TM.at(TM.plan(lengthM, runMs / 1000, motion), tMs / 1000).s / lengthM;
  return Math.min(1, Math.max(0, s));
}

/** How long (ms) into a run of `lengthM` taking `runMs` it gets `share` (0 to 1) of the way, as planned. */
export function timeAtShare(lengthM: number, runMs: number, motion: Motion, share: number): number {
  if (!(lengthM > 0) || !(runMs > 0)) return 0;
  const p = TM.plan(lengthM, runMs / 1000, motion);
  const target = Math.min(1, Math.max(0, share)) * lengthM;
  // Distance only grows with time, so halve the interval until it is under 10 ms.
  let lo = 0;
  let hi = p.T;
  while (hi - lo > 0.01) {
    const mid = (lo + hi) / 2;
    if (TM.onPlan(p, mid).s < target) lo = mid;
    else hi = mid;
  }
  return ((lo + hi) / 2) * 1000;
}
