// How far off the map's timing of each run turned out. When a train reports
// at the point it was drawn running to, it was early or late against the time
// the map gave the run; at the run's average speed, that is how far apart the
// drawn train and the real one were when it got there.
//
// Each run is also scored for the other ways the map could have timed it (the
// timetable's running time alone, the median of recent runs alone; or, against
// train describer times, putting the train back on the berth steps it made),
// so the status shows which would have been closer over the same runs.
//
// Report times are whole minutes, so a single run's error is rough by up to a
// minute either way; over many runs the comparison holds.

/**
 * The ways a run is timed: as drawn, each source on its own, and as drawn but
 * put back on the last berth step it made with a learned place.
 */
export type Timing = 'shown' | 'timetable' | 'learned' | 'fixed';

export interface ScoredRun {
  /** When the train reached the point (ms since epoch). */
  at: number;
  /** How long the run really took. */
  ranMs: number;
  /** Track length of the run, when known. */
  lengthM?: number;
  /** Actual arrival minus each timing's, ms: positive is late. */
  offMs: Partial<Record<Timing, number>>;
}

/** Median, 75th and 90th percentile. */
export interface Spread {
  p50: number;
  p75: number;
  p90: number;
}

export interface TimingScore {
  minutesOff: Spread;
  kmOff?: Spread;
  /** Over runs of LONG_RUN_M or more, where most of a train's time goes. */
  longKmOff?: Spread;
}

export interface PredictionSummary {
  windowMin: number;
  /** Runs that ended where the train was drawn running to. */
  runs: number;
  /** Reports from somewhere else than where the train was drawn running to. */
  elsewhere: number;
  shown?: TimingScore;
  /** Over the runs every compared timing was known for: each, and as drawn. */
  compared?: { runs: number } & Partial<Record<Timing, TimingScore>>;
}

const WINDOW_MS = 60 * 60_000;
// A busy hour is about 16,000 runs.
const MAX_RUNS = 50_000;
// The status is asked for every few seconds; the summary sorts the hour's
// runs, so it is worked out again at most this often.
const SUMMARY_EVERY_MS = 30_000;
export const LONG_RUN_M = 8000;

export class PredictionErrors {
  #compare: readonly Timing[];
  #runs: ScoredRun[] = [];
  #elsewhere: number[] = [];
  #summary?: { now: number; value: PredictionSummary };

  /** `compare`: the timings set against the one drawn, over the runs that have them all. */
  constructor(compare: readonly Timing[] = ['timetable', 'learned']) {
    this.#compare = compare;
  }

  add(run: ScoredRun): void {
    this.#runs.push(run);
    if (this.#runs.length > MAX_RUNS) this.#runs.splice(0, this.#runs.length - MAX_RUNS);
  }

  /** A report somewhere other than where the train was drawn running to. */
  elsewhere(at: number): void {
    this.#elsewhere.push(at);
    if (this.#elsewhere.length > MAX_RUNS) this.#elsewhere.splice(0, this.#elsewhere.length - MAX_RUNS);
  }

  /** Over the hour before `now` (as of up to SUMMARY_EVERY_MS earlier). */
  summary(now: number): PredictionSummary {
    const last = this.#summary;
    if (last && now >= last.now && now - last.now < SUMMARY_EVERY_MS) return last.value;
    const value = this.#summarise(now);
    this.#summary = { now, value };
    return value;
  }

  #summarise(now: number): PredictionSummary {
    const since = now - WINDOW_MS;
    this.#runs = this.#runs.filter((r) => r.at >= since);
    this.#elsewhere = this.#elsewhere.filter((at) => at >= since);
    const runs = this.#runs;
    const out: PredictionSummary = { windowMin: WINDOW_MS / 60_000, runs: runs.length, elsewhere: this.#elsewhere.length };
    if (runs.length) out.shown = score(runs, 'shown');
    const all = runs.filter((r) => this.#compare.every((t) => r.offMs[t] !== undefined));
    if (all.length && this.#compare.length) {
      out.compared = { runs: all.length };
      for (const t of ['shown', ...this.#compare] as const) out.compared[t] = score(all, t);
    }
    return out;
  }
}

function score(runs: ScoredRun[], timing: Timing): TimingScore {
  const minutes: number[] = [];
  const km: number[] = [];
  const longKm: number[] = [];
  for (const r of runs) {
    const off = r.offMs[timing];
    if (off === undefined) continue;
    minutes.push(Math.abs(off) / 60_000);
    if (!(r.lengthM && r.lengthM > 0 && r.ranMs > 0)) continue;
    // Off by that long at the run's average speed, and never more than the run.
    const m = Math.min(r.lengthM, (r.lengthM / r.ranMs) * Math.abs(off));
    km.push(m / 1000);
    if (r.lengthM >= LONG_RUN_M) longKm.push(m / 1000);
  }
  return {
    minutesOff: spread(minutes),
    ...(km.length && { kmOff: spread(km) }),
    ...(longKm.length && { longKmOff: spread(longKm) }),
  };
}

function spread(xs: number[]): Spread {
  // A typed array sorts by value, without a compare function.
  const s = Float64Array.from(xs).sort();
  const at = (p: number) => (s.length ? Math.round(s[Math.floor((s.length - 1) * p)] * 100) / 100 : 0);
  return { p50: at(0.5), p75: at(0.75), p90: at(0.9) };
}

/**
 * How far from each berth step with a learned place the train making it was
 * drawn, just before the step put it back there: on the way, where most of
 * its time goes, rather than only when it gets to the end.
 */
export interface StepErrorSummary {
  windowMin: number;
  steps: number;
  /** As the map drew it (after any earlier step put it back). */
  drawn?: { kmOff: Spread; longKmOff?: Spread };
  /** As TRUST's reports alone would have drawn it. */
  unfixed?: { kmOff: Spread; longKmOff?: Spread };
}

interface StepError {
  at: number;
  drawnM: number;
  unfixedM: number;
  long: boolean;
}

// A busy hour is about 80,000 such steps.
const MAX_STEPS = 150_000;

export class StepErrors {
  #steps: StepError[] = [];
  #summary?: { now: number; value: StepErrorSummary };

  /** A step `lengthM` into a section: how far off (m) the train was drawn there, and would have been from TRUST alone. */
  add(at: number, drawnM: number, unfixedM: number, lengthM: number): void {
    this.#steps.push({ at, drawnM, unfixedM, long: lengthM >= LONG_RUN_M });
    if (this.#steps.length > MAX_STEPS) this.#steps.splice(0, this.#steps.length - MAX_STEPS);
  }

  /** Over the hour before `now` (as of up to SUMMARY_EVERY_MS earlier). */
  summary(now: number): StepErrorSummary {
    const last = this.#summary;
    if (last && now >= last.now && now - last.now < SUMMARY_EVERY_MS) return last.value;
    const since = now - WINDOW_MS;
    this.#steps = this.#steps.filter((s) => s.at >= since);
    const steps = this.#steps;
    const value: StepErrorSummary = { windowMin: WINDOW_MS / 60_000, steps: steps.length };
    if (steps.length) {
      const long = steps.filter((s) => s.long);
      const km = (xs: StepError[], key: 'drawnM' | 'unfixedM') => spread(xs.map((s) => s[key] / 1000));
      for (const [name, key] of [['drawn', 'drawnM'], ['unfixed', 'unfixedM']] as const) {
        value[name] = { kmOff: km(steps, key), ...(long.length && { longKmOff: km(long, key) }) };
      }
    }
    this.#summary = { now, value };
    return value;
  }
}

/** Where a train was seen to be against where it was drawn: arriving, leaving, or between the two. */
export type Sighting = 'arrive' | 'depart' | 'midRun';

/**
 * How far from where they were seen trains were drawn, by when they were
 * seen: arriving at a station, leaving one, or on the way between the two
 * (where a train running the usual way between those times would have been).
 */
export type PositionErrorSummary = { windowMin: number } & Partial<Record<Sighting, { seen: number; kmOff: Spread }>>;

// A busy hour is about 9,000 sightings.
const MAX_SIGHTINGS = 50_000;

export class PositionErrors {
  #seen: { at: number; kind: Sighting; km: number }[] = [];
  #summary?: { now: number; value: PositionErrorSummary };

  add(kind: Sighting, at: number, km: number): void {
    if (!Number.isFinite(km)) return;
    this.#seen.push({ at, kind, km });
    if (this.#seen.length > MAX_SIGHTINGS) this.#seen.splice(0, this.#seen.length - MAX_SIGHTINGS);
  }

  /** Over the hour before `now` (as of up to SUMMARY_EVERY_MS earlier). */
  summary(now: number): PositionErrorSummary {
    const last = this.#summary;
    if (last && now >= last.now && now - last.now < SUMMARY_EVERY_MS) return last.value;
    const since = now - WINDOW_MS;
    this.#seen = this.#seen.filter((s) => s.at >= since);
    const value: PositionErrorSummary = { windowMin: WINDOW_MS / 60_000 };
    for (const kind of ['arrive', 'depart', 'midRun'] as const) {
      const km = this.#seen.filter((s) => s.kind === kind).map((s) => s.km);
      if (km.length) value[kind] = { seen: km.length, kmOff: spread(km) };
    }
    this.#summary = { now, value };
    return value;
  }
}
