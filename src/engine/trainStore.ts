// Turns TRUST messages into a map-ready view of where each train is.
//
// TRUST only reports a train when it passes a timing point, so positions are
// estimated: after a departure the train runs from that point toward
// `next_report_stanox`, taking `next_report_run_time` minutes, or, once
// enough trains of its kind have run that section, halfway between that and
// what they usually take. The browser interpolates along that segment; the
// server only sends segment changes.
//
// In live mode the train describer's berth steps are kept with the train whose
// headcode they carry, and learned as places along each section (see
// berthPlaces.ts). They also draw it: a train is drawn leaving at the
// describer's time for its report, to the second, and put back wherever a step
// it makes on the way is learned to be, then on at the same pace.
//
// Beyond the Channel Tunnel nothing reports a train, so it is drawn there by
// its timetable: as late as it last was in Great Britain, or on time before
// it gets there.

import type { FeedStatus, PlannedStop } from '../feeds/feed.ts';
import type { ScheduleInfo, ScheduleLookup } from '../schedule/timetable.ts';
import { type BerthPlaces, berthKey } from './berthPlaces.ts';
import { isAbroad, type LocationIndex, type Place } from './locations.ts';
import { type Motion, railRates } from './motion.ts';
import { PredictionErrors, type PredictionSummary, type ScoredRun, StepErrors, type StepErrorSummary } from './predictionErrors.ts';
import { drawnShareAt, shareAt, timeAtShare } from './runProfile.ts';
import type { Leg, RunTimes } from './runTimes.ts';
import type { BerthStep, Smart } from './smart.ts';
import {
  MSG_ACTIVATION,
  MSG_CANCELLATION,
  MSG_CHANGE_OF_IDENTITY,
  MSG_MOVEMENT,
  type MovementBody,
  type TrustBody,
  type TrustMessage,
} from '../trust/types.ts';

export type TrainState = 'moving' | 'stopped' | 'terminated';

export interface TrainView {
  id: string; // TRUST train_id
  headcode: string;
  toc: string;
  operator?: string;
  freight: boolean;
  state: TrainState;
  from: Place;
  to: Place | null;
  /** When the train left `from` (ms since epoch, UTC). */
  departedAt: number;
  /** Expected running time from `from` to `to`. */
  runMs: number;
  /** How it runs the section (speeding up, braking), for drawing it; absent: at one speed. */
  motion?: Motion;
  /** For a standing train, where it runs to next (so the map can show which way it faces). */
  toward?: string;
  /** Minutes against the timetable; negative means early. */
  delayMin: number;
  platform?: string;
  /** When the last report for this train happened (ms since epoch, UTC). */
  reportedAt: number;
  /**
   * Average speed over the current section, km/h: track length over expected
   * running time. An estimate, not a measured speed; 0 when standing.
   */
  speedKmh?: number;
  /** Average speed over the last completed section, from actual report times. */
  measuredKmh?: number;
  measuredSection?: string;
  /** The train's timetabled top speed, km/h, which the speeds above never exceed. */
  topKmh?: number;
  /** TfL network (Underground, DLR, Overground, Elizabeth line); absent for National Rail. */
  mode?: 'tube' | 'dlr' | 'overground' | 'elizabeth-line';
  line?: string;
  color?: string;
  /** Where the train started and where it terminates (National Rail: from its schedule). */
  origin?: string;
  destination?: string;
  /** Drawn by its timetable alone, where nothing reports it (beyond the Channel Tunnel). */
  estimated?: boolean;
}

/** Everything needed to carry trains over a server restart. */
export interface StoreState {
  version: 1;
  savedAt: number;
  trains: TrainRecord[];
}

export interface TrainChanges {
  upserts: TrainView[];
  removals: string[];
}

export interface StoreStats {
  messages: number;
  byType: Record<string, number>;
  /** Movement reports at locations with no known coordinates. */
  unplacedReports: number;
  lastMessageAt: number | null;
}

/** Live mode: the train describer's berth steps, and how they would place trains. */
export interface BerthStats {
  feed?: FeedStatus;
  steps: {
    received: number;
    /** Kept with the one train on the map whose headcode they carry. */
    kept: number;
    /** Dropped: more than one train on the map near where the step is has that headcode. */
    sharedHeadcode: number;
    /** Dropped: no train with that headcode is anywhere near (another train elsewhere has it too). */
    farAway: number;
  };
  runs: {
    /**
     * Runs that ended where they were drawn running to, with berth steps and
     * a track length; not those stopping there but first heard of leaving.
     */
    ended: number;
    /** Of those, with the train describer's time for leaving (from SMART), and for getting there. */
    exactStart: number;
    exactEnd: number;
    /** Runs with both, whose steps were learned. */
    learned: number;
    /** Steps on learned runs left out: in a TD area nowhere near that section. */
    untrustedSteps: number;
  };
  smartRows: number;
  places: { steps: number; placed: number; places: number };
  /** Trains drawn from the steps they make (BERTH_FIX=off draws them from TRUST alone). */
  fixes: {
    on: boolean;
    /** Runs drawn leaving at the describer's time: from TRUST's report, or a step that came after it. */
    exactStarts: number;
    lateStarts: number;
    /** Steps a moving train made with a learned place on the section it is drawn on. */
    steps: number;
    /** Of those, left alone: further along than any train could have got since it left. */
    tooFast: number;
    /** And those that put it back MIN_FIX_M or more, or its arrival MIN_FIX_MS (sent to browsers). */
    moved: number;
  };
  /**
   * How far off trains were drawn at each placed step they made, just before
   * it put them back: as the server has them (a browser takes up to about
   * 40 seconds more to catch up), and from TRUST's reports alone.
   */
  atSteps: StepErrorSummary;
  /**
   * Against the train describer's time for getting there: as drawn, and put
   * back on the last placed step before it (not the step it got there by,
   * which is what times getting there).
   */
  predictions: PredictionSummary;
}

/** One reported location, with arrival and/or departure merged. */
export interface HistoryEntry {
  key: string;
  name: string;
  arr?: number;
  dep?: number;
  pass: boolean;
  delayMin: number;
  /** The platform it reported at here, when TRUST gives one. */
  platform?: string;
}

interface TrainRecord {
  id: string;
  toc: string;
  /** Set by a change of identity; otherwise derived from the id. */
  headcode?: string;
  view?: TrainView;
  history: HistoryEntry[];
  lastSeen: number;
  measured?: { kmh: number; section: string };
  /** Where its latest report said it reports next, so a run between consecutive reporting points can be timed. */
  nextKey?: string;
  /**
   * How the current run was planned from its report at `from` (ms since
   * epoch): the section and stop pattern it was planned as, which its run is
   * then recorded under, and the timetable's and the learned time, so each
   * can be scored when the train gets there.
   */
  timing?: {
    leg: Leg;
    from: number;
    fromArrives: boolean;
    timetableMs: number;
    learnedMs?: number;
    /** When it was drawn leaving: the describer's time (`exactLeft`), else from TRUST's. */
    left: number;
    exactLeft: boolean;
    /** When TRUST's report alone has it leave, for scoring how that would draw it. */
    trustLeft: number;
    /**
     * When it is scored as drawn leaving: as `departedAt`, but not put back on
     * a step that makes a report where it runs to, which times getting there
     * and so would score itself.
     */
    shownFrom: number;
    /** The time of the last berth step it was put back on. */
    fixedAt?: number;
  };
  /** From the activation message: which schedule, starting which day. */
  uid?: string;
  runDate?: string;
  schedule?: ScheduleInfo;
}

export type OperatorNameFn = (toc: string, atoc?: string) => string | undefined;

/** Track distance in metres between two location keys, if known. */
export type DistanceFn = (fromKey: string, toKey: string) => number | null;

// Reports closer together than this give a meaningless speed.
const MIN_MEASURE_MS = 30_000;
// Above GB line speeds (200 km/h, with margin): a bad report, path or timing.
const MAX_KMH = 225;
// Over a train's own top speed, an average comes from rounded times or a path a
// little long: shown as the top speed. Over this many times it, something is wrong.
const OVER_TOP_SPEED = 1.5;

const MAX_HISTORY = 150;

// Longer than this between two places abroad is a misread time, not a train.
const MAX_LEG_ABROAD_MS = 6 * 60 * 60_000;
interface AbroadPlan {
  stops: PlannedStop[];
  complete: boolean;
}

const TERMINATED_LINGER_MS = 2 * 60_000;
const STALE_AFTER_MS = 30 * 60_000;
// How far a report's planned time may be from the timetable's for the same place.
const PLANNED_TOLERANCE_MS = 2 * 60_000;
// TRUST timestamps have been seen in UK local time rather than UTC, which
// puts them an hour in the future during BST.
const BST_SKEW_MS = 60 * 60_000;
// TRUST cuts its times down to the minute: against the train describer steps
// they come from, 99% are 0 to 59 seconds before the event. So an event
// happened half a minute after its stamp, on average, and a train is drawn
// from then. Times shown in its stops stay TRUST's own.
export const ROUNDED_DOWN_MS = 30_000;

// Berth steps kept per train: a long section at a step every 40 seconds.
const MAX_STEPS = 300;
// SMART offsets are under ten minutes either way, so a report's step is never
// further from it than this.
const STEPS_KEPT_MS = 12 * 60_000;
// Steps for a headcode no train on the map carries yet are kept this long (at
// most this many): a train's first report comes seconds after its step.
const UNCLAIMED_MS = 3 * 60_000;
const MAX_UNCLAIMED = 20;
// Headcodes repeat around the country. A TD area SMART does not tie to either
// end of a section is still on it if a place SMART does tie it to is within
// about this far of the section (or of where a train stands); a train
// elsewhere with the same headcode is mostly hundreds of kilometres away.
const AREA_REACH_M = 20_000;
// A step this close to either end of a run is the train leaving or arriving.
const STEP_MARGIN_MS = 3000;
// Shorter than this between the describer's times for leaving and arriving is a bad match.
const MIN_PLACED_RUN_MS = 20_000;
// A berth step puts a train back only if that moves it at least this far: a
// smaller correction is not worth sending to every browser. Unless it moves
// when the train gets there by at least this much (slowing for a stop, a few
// metres can be many seconds). Most steps clear one or the other: pushes are
// mostly TRUST's reports and TfL's predictions, not these.
const MIN_FIX_M = 50;
const MIN_FIX_MS = 5000;

// Headcode first digit 0/3/4/5/6/7/8 is light engines, empty stock or freight.
const NON_PASSENGER_CLASSES = new Set(['0', '3', '4', '5', '6', '7', '8']);

/** The train's timetabled top speed in km/h, when its schedule gives one. */
function topKmhOf(rec: TrainRecord): number | undefined {
  const mph = Number(rec.schedule?.service?.speed);
  return mph > 0 ? Math.round(mph * 1.609) : undefined;
}

/**
 * What kind of train, for timing it: the schedule's power type and timing
 * load (what the timetable's own running times are worked out for), or,
 * before the schedule is known, its operator and the headcode's class digit.
 */
export function profileOf(rec: { toc: string; id: string; headcode?: string; schedule?: ScheduleInfo }): string {
  const s = rec.schedule?.service;
  if (s?.power || s?.timingLoad) return `t:${s.power ?? ''}/${s.timingLoad ?? ''}`;
  return `c:${rec.toc}/${(rec.headcode ?? headcodeOf(rec.id))[0]}`;
}

/** A speed no higher than the train can go: capped at its top speed, or nothing if far over it. */
function capped(kmh: number | undefined, topKmh: number | undefined): number | undefined {
  if (kmh === undefined || !topKmh) return kmh;
  return kmh > topKmh * OVER_TOP_SPEED ? undefined : Math.min(kmh, topKmh);
}

export function trustTime(raw: string | null | undefined, receivedAt: number): number {
  const t = Number(raw);
  if (!raw || !Number.isFinite(t) || t <= 0) return receivedAt;
  if (t - receivedAt > 30 * 60_000) return t - BST_SKEW_MS;
  return t;
}

export function headcodeOf(trainId: string): string {
  return trainId.slice(2, 6);
}

export class TrainStore {
  #locations: LocationIndex;
  #operatorName: OperatorNameFn;
  #distance: DistanceFn | null;
  #skipTocs: ReadonlySet<string>;
  #runTimes: RunTimes | null;
  #berthPlaces: BerthPlaces | null;
  #smart: Smart | null = null;
  /** Each TD area's places that SMART ties it to and that are on the map. */
  #areaPlaces = new Map<string, Place[]>();
  #berthFeed: (() => FeedStatus) | null = null;
  #timetable: ScheduleLookup | null = null;
  #feedStops: ((trainId: string) => PlannedStop[] | undefined) | null = null;
  #trains = new Map<string, TrainRecord>();
  #changed = new Set<string>();
  #removed = new Set<string>();
  #stats: StoreStats = { messages: 0, byType: {}, unplacedReports: 0, lastMessageAt: null };
  #predictions = new PredictionErrors();
  /** Recent berth steps per train id, and which trains on the map carry each headcode. */
  #steps = new Map<string, BerthStep[]>();
  #unclaimed = new Map<string, BerthStep[]>();
  #byHeadcode = new Map<string, Set<string>>();
  #indexedAs = new Map<string, string>();
  #berthStats = {
    steps: { received: 0, kept: 0, sharedHeadcode: 0, farAway: 0 },
    runs: { ended: 0, exactStart: 0, exactEnd: 0, learned: 0, untrustedSteps: 0 },
    fixes: { exactStarts: 0, lateStarts: 0, steps: 0, tooFast: 0, moved: 0 },
  };
  #berthPredictions = new PredictionErrors(['fixed']);
  /** Each schedule's plan abroad (see #abroadPlan), once worked out. */
  #abroadPlans = new WeakMap<ScheduleInfo, AbroadPlan | null>();
  #stepErrors = new StepErrors();
  #fixing = true;

  constructor(
    locations: LocationIndex,
    operatorName: OperatorNameFn = () => undefined,
    distance: DistanceFn | null = null,
    /** Operators whose trains another source already shows. */
    skipTocs: ReadonlySet<string> = new Set(),
    /** Where to record how long each section run took (live mode). */
    runTimes: RunTimes | null = null,
    /** Where to learn the places of the train describer's berth steps (live mode). */
    berthPlaces: BerthPlaces | null = null,
  ) {
    this.#locations = locations;
    this.#operatorName = operatorName;
    this.#distance = distance;
    this.#skipTocs = skipTocs;
    this.#runTimes = runTimes;
    this.#berthPlaces = berthPlaces;
  }

  apply(msg: TrustMessage, receivedAt: number): void {
    if (!msg || typeof msg !== 'object') return;
    const type = msg.header?.msg_type;
    if (!type || !msg.body) return;
    this.#stats.messages++;
    this.#stats.byType[type] = (this.#stats.byType[type] ?? 0) + 1;
    this.#stats.lastMessageAt = receivedAt;

    switch (type) {
      case MSG_ACTIVATION:
        this.#activate(msg.body, receivedAt);
        break;
      case MSG_MOVEMENT:
        this.#move(msg.body as unknown as MovementBody, receivedAt);
        break;
      case MSG_CANCELLATION:
        this.#remove(msg.body.train_id);
        break;
      case MSG_CHANGE_OF_IDENTITY:
        this.#changeIdentity(msg.body.train_id, msg.body.revised_train_id);
        break;
      // Reinstatement, change of origin and change of location do not move a
      // train on the map; its next movement report will.
    }
  }

  /**
   * Live mode: berth steps from the train describer, each kept with the train
   * on the map whose headcode it carries, if it is anywhere near where the
   * step is. Of two trains with the same headcode, the one near it; if both
   * or neither are, the step is dropped. One no train on the map carries is
   * kept a few minutes for a train about to make its first report.
   */
  berthSteps(steps: readonly BerthStep[]): void {
    if (!this.#berthPlaces) return;
    const stats = this.#berthStats.steps;
    for (const step of steps) {
      stats.received++;
      const ids = this.#byHeadcode.get(step.descr);
      if (!ids) {
        let waiting = this.#unclaimed.get(step.descr);
        if (!waiting) this.#unclaimed.set(step.descr, (waiting = []));
        waiting.push(step);
        if (waiting.length > MAX_UNCLAIMED) waiting.shift();
        continue;
      }
      const near = [...ids].filter((i) => this.#nearTrain(step.area, i));
      if (near.length !== 1) {
        if (near.length) stats.sharedHeadcode++;
        else stats.farAway++;
        continue;
      }
      const [id] = near;
      let list = this.#steps.get(id);
      if (!list) this.#steps.set(id, (list = []));
      list.push(step);
      if (list.length > MAX_STEPS) list.splice(0, list.length - MAX_STEPS);
      stats.kept++;
      this.#fix(this.#trains.get(id)!, step);
    }
  }

  /** Live mode: whether berth steps draw trains (on by default), or are only learned and scored. */
  setBerthFixes(on: boolean): void {
    this.#fixing = on;
  }

  /** Live mode: which berth steps make which TRUST events (SMART), for the describer's times of TRUST's reports. */
  setSmart(smart: Smart | null): void {
    this.#smart = smart;
    this.#areaPlaces.clear();
  }

  /** Live mode: the train describer feed's connection, for the status. */
  setBerthFeed(status: (() => FeedStatus) | null): void {
    this.#berthFeed = status;
  }

  /** Moves trains on abroad by their timetable, and drops those that terminated a while ago or stopped reporting. */
  prune(now: number): void {
    for (const [id, rec] of this.#trains) {
      this.#abroad(rec, now);
      const v = rec.view;
      const idle = now - rec.lastSeen;
      if (v?.state === 'terminated' && idle > TERMINATED_LINGER_MS) this.#remove(id);
      else if (idle > STALE_AFTER_MS + (v?.runMs ?? 0)) this.#remove(id);
    }
    for (const [descr, waiting] of this.#unclaimed) {
      if (waiting.at(-1)!.time < now - UNCLAIMED_MS) this.#unclaimed.delete(descr);
    }
  }

  /** Changes since the previous call, for pushing to connected browsers. */
  drainChanges(): TrainChanges {
    const upserts: TrainView[] = [];
    for (const id of this.#changed) {
      const view = this.#trains.get(id)?.view;
      if (view) upserts.push(view);
    }
    const removals = [...this.#removed];
    this.#changed.clear();
    this.#removed.clear();
    return { upserts, removals };
  }

  /** Current view and reported locations so far, for the train detail panel. */
  train(id: string): { view: TrainView; history: readonly HistoryEntry[] } | undefined {
    const rec = this.#trains.get(id);
    return rec?.view ? { view: rec.view, history: rec.history } : undefined;
  }

  snapshot(): TrainView[] {
    const out: TrainView[] = [];
    for (const rec of this.#trains.values()) if (rec.view) out.push(rec.view);
    return out;
  }

  get stats(): StoreStats & { tracked: number; onMap: number; runTimes?: { sections: number; runs: number }; predictions: PredictionSummary; berths?: BerthStats } {
    let onMap = 0;
    for (const rec of this.#trains.values()) if (rec.view) onMap++;
    const now = this.#stats.lastMessageAt ?? 0;
    return {
      ...this.#stats,
      tracked: this.#trains.size,
      onMap,
      ...(this.#runTimes && { runTimes: this.#runTimes.stats }),
      predictions: this.#predictions.summary(now),
      ...(this.#berthPlaces && {
        berths: {
          ...(this.#berthFeed && { feed: this.#berthFeed() }),
          steps: { ...this.#berthStats.steps },
          runs: { ...this.#berthStats.runs },
          smartRows: this.#smart?.size ?? 0,
          places: this.#berthPlaces.stats,
          fixes: { on: this.#fixing, ...this.#berthStats.fixes },
          atSteps: this.#stepErrors.summary(now),
          predictions: this.#berthPredictions.summary(now),
        },
      }),
    };
  }

  /** Live mode: schedules give trains their origin, destination and operator. Swapped daily. */
  setTimetable(timetable: ScheduleLookup | null): void {
    this.#timetable = timetable;
    // Trains restored from a snapshot carry their schedule as described then.
    for (const rec of this.#trains.values()) {
      const s = rec.schedule;
      const fresh = s && timetable?.byUid(s.uid, s.date);
      if (!fresh) continue;
      rec.schedule = fresh;
      if (!rec.view) continue;
      rec.view = { ...rec.view, operator: this.#operatorName(rec.toc, fresh.atoc), origin: fresh.origin, destination: fresh.destination };
      this.#changed.add(rec.id);
    }
  }

  /** For a feed that plans its own trains (the demo): their stops by train id, used when there is no schedule. */
  setPlannedStops(plannedStops: ((trainId: string) => PlannedStop[] | undefined) | null): void {
    this.#feedStops = plannedStops;
  }

  /** Which schedule a train runs to, once known. */
  scheduleOf(id: string): ScheduleInfo | undefined {
    return this.#trains.get(id)?.schedule;
  }

  /** Every train, for saving across a restart. */
  exportState(now: number): StoreState {
    return { version: 1, savedAt: now, trains: [...this.#trains.values()] };
  }

  /** Brings back trains saved by exportState, unless they have gone quiet since. Returns how many. */
  importState(state: StoreState, now: number): number {
    if (state?.version !== 1 || !Array.isArray(state.trains)) return 0;
    let n = 0;
    for (const rec of state.trains) {
      if (!rec?.id || this.#trains.has(rec.id) || now - rec.lastSeen > STALE_AFTER_MS) continue;
      // A train standing where the last run could not place it (a junction
      // since given a position) moves to its last report.
      const last = this.#locations.get(rec.history.at(-1)?.key);
      if (rec.view && !rec.view.estimated && rec.view.state !== 'moving' && last && last.key !== rec.view.from.key) rec.view = { ...rec.view, from: last };
      // Its run may have ended while nobody was listening, so it is neither
      // recorded nor scored (see #score).
      rec.timing = undefined;
      this.#trains.set(rec.id, rec);
      this.#index(rec);
      if (rec.view) this.#changed.add(rec.id);
      n++;
    }
    return n;
  }

  #activate(body: TrustBody, receivedAt: number): void {
    const id = body.train_id;
    if (!id || this.#trains.has(id) || this.#skipTocs.has(body.toc_id ?? '')) return;
    this.#trains.set(id, {
      id,
      toc: body.toc_id ?? '',
      history: [],
      lastSeen: receivedAt,
      uid: body.train_uid?.trim() || undefined,
      // The day the train starts, YYYY-MM-DD.
      runDate: body.tp_origin_timestamp?.slice(0, 10) || undefined,
    });
    // At once: one coming from abroad is drawn there before it reports.
    const rec = this.#trains.get(id)!;
    if (rec.uid && rec.runDate) rec.schedule = this.#timetable?.byUid(rec.uid, rec.runDate);
  }

  #move(body: MovementBody, receivedAt: number): void {
    const id = body.train_id;
    if (!id || this.#skipTocs.has(body.toc_id ?? '')) return;
    // TRUST's few reports from abroad (Eurostar leaving Paris or Brussels)
    // come hours late, timed in Central European Time, often after the train
    // has reported in Great Britain: they would draw it going back. Where a
    // train is beyond the tunnel is its timetable's to say (see #abroad).
    if (isAbroad(body.loc_stanox)) return;
    let rec = this.#trains.get(id);
    if (!rec) {
      rec = { id, toc: body.toc_id ?? '', history: [], lastSeen: receivedAt };
      this.#trains.set(id, rec);
    }
    rec.lastSeen = receivedAt;
    if (body.toc_id) rec.toc = body.toc_id;

    const at = trustTime(body.actual_timestamp, receivedAt);
    // Without a stamp of TRUST's own, `at` is when the report came: not cut down.
    const stamp = Number(body.actual_timestamp);
    const happened = Number.isFinite(stamp) && stamp > 0 ? at + ROUNDED_DOWN_MS : at;
    const delayMin = delayOf(body);
    // The first report from somewhere new ends the run the train was drawn on.
    if (rec.view?.state === 'moving' && body.loc_stanox && rec.history.at(-1)?.key !== body.loc_stanox) this.#score(rec, rec.view, body.loc_stanox, at, happened, body.event_type === 'ARRIVAL');
    // Steps from well before this report, or before the run still being drawn
    // began, can no longer place a run.
    this.#trimSteps(id, Math.min(at, rec.timing?.from ?? at) - STEPS_KEPT_MS);
    this.#record(rec, body, at, delayMin);
    rec.nextKey = body.next_report_stanox || undefined;
    this.#findSchedule(rec, body, receivedAt);
    const scheduled = {
      operator: this.#operatorName(rec.toc, rec.schedule?.atoc),
      origin: rec.schedule?.origin,
      destination: rec.schedule?.destination,
    };

    // A location we cannot place (junction, yard) still tells us where the
    // train goes next; carry on from its last known position.
    const placed = this.#locations.get(body.loc_stanox);
    if (!placed) this.#stats.unplacedReports++;
    const here = placed ?? rec.view?.from;
    if (!here) return;

    const headcode = rec.headcode ?? headcodeOf(id);
    const base = {
      id,
      headcode,
      toc: rec.toc,
      ...scheduled,
      freight: NON_PASSENGER_CLASSES.has(headcode[0]),
      from: here,
      delayMin,
      platform: body.platform?.trim() || undefined,
      reportedAt: at,
      departedAt: happened,
      measuredKmh: capped(rec.measured?.kmh, topKmhOf(rec)),
      measuredSection: rec.measured?.section,
      topKmh: topKmhOf(rec),
    };
    // Not abroad, where nothing reports it: its timetable draws it there (see #abroad).
    const next = isAbroad(body.next_report_stanox) ? undefined : this.#locations.get(body.next_report_stanox);
    const runMin = Number(body.next_report_run_time);
    // Places report an arrival for trains running through as well. The
    // timetable says whether the train stops here; without it, a junction or
    // signal is passed and a station is a stop.
    const passing = body.event_type === 'ARRIVAL' && rec.view?.state === 'moving'
      && (this.#passesAt(rec, here.key, plannedTime(body, receivedAt)) ?? Boolean(placed?.timingPoint));
    // Reports at unplaced timing points are almost always passes.
    const running = body.event_type === 'DEPARTURE' || !placed || passing;

    if (body.train_terminated === 'true' || body.planned_event_type === 'DESTINATION') {
      rec.timing = undefined;
      rec.view = { ...base, state: 'terminated', to: null, runMs: 0, speedKmh: 0 };
    } else if (running && next && next.key !== here.key && runMin > 0) {
      const section = this.#sectionPlan(rec, body.loc_stanox, plannedTime(body, receivedAt), next.key);
      // A late train can make up the time the timetable pads into the run
      // (but runs no faster than its plan without the padding).
      const recoverMs = delayMin > 0 ? Math.min(section.allowanceMs, delayMin * 60_000, runMin * 30_000) : 0;
      const timetableMs = runMin * 60_000 - recoverMs;
      // TRUST reports many passes as departures: the timetable says which they are.
      const passesHere = placed ? this.#passesAt(rec, here.key, plannedTime(body, receivedAt)) : undefined;
      const motion: Motion = {
        startsStopped: placed
          ? passesHere !== undefined ? !passesHere : body.event_type === 'DEPARTURE' && body.planned_event_type !== 'PASS' && !passing
          : rec.view?.state === 'moving' ? rec.view.motion?.startsStopped ?? false : rec.view?.state === 'stopped',
        // Without a timetable, as for reports: a junction or signal is passed, a station is a stop.
        endsStopped: section.endsStopped ?? !next.timingPoint,
        ...railRates(headcode, rec.schedule),
      };
      // What trains of its kind, run like this, have taken from here on. The
      // run is recorded under this same leg when it ends (TRUST's own planned
      // event types never say a train passes a place, so they can't key it).
      const leg: Leg = { from: body.loc_stanox, to: next.key, profile: profileOf(rec), startsStopped: motion.startsStopped, endsStopped: motion.endsStopped };
      const learnedMs = this.#runTimes?.estimate(leg)?.ms;
      // From an unplaced junction the train is drawn from the last place we
      // can draw: time the run from when it left there (not from the
      // junction), so it carries on instead of jumping back, at a true speed.
      let departedAt = happened;
      if (!placed) {
        const left = rec.history.findLast((h) => h.key === here.key);
        const leftAt = left?.dep ?? left?.arr;
        departedAt = Math.min(happened, leftAt !== undefined ? leftAt + ROUNDED_DOWN_MS : rec.view?.state === 'moving' ? rec.view.departedAt : happened);
      }
      const trustLeft = departedAt;
      // The second it happened, from the berth step SMART says makes this report.
      const exact = placed ? this.#exactStart(id, headcode, body.loc_stanox, body.event_type === 'ARRIVAL', at, motion.startsStopped) : undefined;
      if (exact !== undefined) departedAt = exact;
      // Halfway between the two: on a sample of runs, closer than either alone
      // (the status keeps scoring all three, so this can be checked).
      const runMs = (exact ?? happened) + (learnedMs === undefined ? timetableMs : (timetableMs + learnedMs) / 2) - departedAt;
      rec.timing = {
        leg,
        from: at,
        fromArrives: body.event_type === 'ARRIVAL',
        timetableMs,
        ...(learnedMs !== undefined && { learnedMs }),
        left: departedAt,
        exactLeft: exact !== undefined,
        trustLeft,
        shownFrom: departedAt,
      };
      rec.view = { ...base, departedAt, state: 'moving', to: next, runMs, motion, speedKmh: capped(this.#speedKmh(here.key, next.key, runMs), base.topKmh) };
    } else if (placed && !passing) {
      const toward = next && next.key !== here.key ? next.key : undefined;
      rec.timing = undefined;
      rec.view = { ...base, state: 'stopped', to: null, runMs: 0, speedKmh: 0, toward };
    } else {
      rec.view = { ...rec.view!, ...scheduled, delayMin, reportedAt: at, measuredKmh: base.measuredKmh, measuredSection: base.measuredSection, topKmh: base.topKmh, estimated: undefined };
    }
    this.#index(rec);
    // Steps it made on a run just planned, before TRUST's report came (TRUST lags the describer).
    if (rec.timing && rec.timing.from === at && rec.view?.state === 'moving') {
      const left = rec.timing.left + STEP_MARGIN_MS;
      for (const s of (this.#steps.get(id) ?? []).filter((x) => x.time > left).sort((a, b) => a.time - b.time)) this.#fix(rec, s);
    }
    this.#changed.add(id);
    // Removed and re-added within one push: the browser must not drop it.
    this.#removed.delete(id);
  }

  /**
   * Ties a train to its schedule: by the activation's schedule id, or, for a
   * train already running when we started listening, by headcode, place and
   * planned time.
   */
  #findSchedule(rec: TrainRecord, body: MovementBody, receivedAt: number): void {
    const timetable = this.#timetable;
    // Looked up at the activation, and again at the first report: a short-notice change may have come between.
    if ((rec.schedule && rec.history.length > 1) || !timetable) return;
    if (rec.uid && rec.runDate) rec.schedule = timetable.byUid(rec.uid, rec.runDate);
    if (rec.schedule || !body.planned_timestamp || !body.loc_stanox) return;
    const planned = plannedTime(body, receivedAt);
    if (Number.isFinite(planned) && planned > 0) {
      rec.schedule = timetable.match(rec.headcode ?? headcodeOf(rec.id), body.loc_stanox, planned);
    }
  }

  /**
   * Whether the train's schedule runs through `key` without stopping at
   * about `plannedMs`; undefined when the schedule does not say. By time as
   * well as place: a train may pass one place several times (railhead
   * treatment trains go out and back along each line).
   */
  #passesAt(rec: TrainRecord, key: string, plannedMs: number): boolean | undefined {
    const at = this.#plannedAt(rec, key, plannedMs);
    const p = at?.stops[at.i];
    return p && !p.call && p.arr === undefined;
  }

  /** Where in the train's schedule it is timed at `key` at about `plannedMs`. */
  #plannedAt(rec: TrainRecord, key: string, plannedMs: number): { stops: PlannedStop[]; i: number } | undefined {
    if (!Number.isFinite(plannedMs)) return undefined;
    const s = rec.schedule;
    const stops = s ? this.#timetable?.plannedStops?.(s.uid, s.date) : this.#feedStops?.(rec.id);
    if (!stops) return undefined;
    let best = -1;
    let gap = PLANNED_TOLERANCE_MS;
    stops.forEach((p, i) => {
      const g = p.key === key ? Math.abs((p.arr ?? p.dep ?? Infinity) - plannedMs) : Infinity;
      if (g <= gap) [best, gap] = [i, g];
    });
    return best >= 0 ? { stops, i: best } : undefined;
  }

  /**
   * From the schedule, for the run from `key` (timed there at `plannedMs`)
   * on to `nextKey`: whether the train stops there, and the allowances
   * padded into the run. Nothing known without a schedule.
   */
  #sectionPlan(rec: TrainRecord, key: string, plannedMs: number, nextKey: string): { endsStopped?: boolean; allowanceMs: number } {
    const at = this.#plannedAt(rec, key, plannedMs);
    if (!at) return { allowanceMs: 0 };
    let allowanceMs = 0;
    for (let j = at.i; j + 1 < at.stops.length; j++) {
      allowanceMs += at.stops[j].allowanceMs ?? 0;
      const p = at.stops[j + 1];
      if (p.key === nextKey) return { endsStopped: p.call || p.arr !== undefined, allowanceMs };
    }
    return { allowanceMs: 0 };
  }

  /**
   * A train abroad, beyond the last place in Great Britain it reported at (or
   * before the first), drawn where its timetable has it, as late as it last
   * was. Kept on the map while it runs there, and terminated at the end.
   */
  #abroad(rec: TrainRecord, now: number): void {
    const plan = rec.schedule && this.#abroadPlan(rec.schedule);
    // Ended here. TRUST may end it at the tunnel, where it leaves Great Britain: carried on.
    if (!plan || (rec.view?.state === 'terminated' && rec.view.estimated)) return;
    const { stops } = plan;
    const last = rec.history.at(-1);
    let points: { place: Place; arr: number; dep: number; stops: boolean }[];
    // Whether its last point is where it ends; if not, it stands there until it reports or goes stale.
    let ends: boolean;
    let after: string | undefined;
    const point = (p: PlannedStop, shift: number) => ({
      place: this.#locations.get(p.key)!,
      arr: (p.arr ?? p.dep)! + shift,
      dep: (p.dep ?? p.arr)! + shift,
      stops: p.call || p.arr !== undefined,
    });
    if (last) {
      // Gone abroad: everything after where it last reported is abroad.
      const i = stops.findLastIndex((p) => p.key === last.key);
      if (i < 0 || i === stops.length - 1 || !stops.slice(i + 1).every((p) => isAbroad(p.key))) return;
      const delayMs = last.delayMin * 60_000;
      // From when it left there, as its reports draw it (see ROUNDED_DOWN_MS).
      const left = (last.dep ?? last.arr ?? now) + ROUNDED_DOWN_MS;
      points = [{ ...point(stops[i], delayMs), arr: left, dep: left }, ...stops.slice(i + 1).map((p) => point(p, delayMs))];
      ends = plan.complete;
    } else {
      // Still to come: from where it starts abroad to the first place it reports at.
      const g = stops.findIndex((p) => !isAbroad(p.key));
      if (g <= 0) return;
      points = stops.slice(0, g + 1).map((p) => point(p, 0));
      ends = false;
      after = stops[g + 1]?.key;
    }
    if (now < points[0].dep) {
      // Kept until it sets off.
      if (!last) rec.lastSeen = now;
      return;
    }
    const k = points.findLastIndex((p) => p.dep <= now);
    const at = k + 1 < points.length && now >= points[k + 1].arr ? k + 1 : k;
    const end = at === points.length - 1;
    const state: TrainState = end && ends ? 'terminated' : end || at > k ? 'stopped' : 'moving';
    const [a, b] = state === 'moving' ? [points[k], points[k + 1]] : [points[at], undefined];
    const departedAt = b ? a.dep : a.arr;
    // Past the end of its plan, with no report to take over: the usual rule drops it.
    if (!end || ends) rec.lastSeen = now;
    const was = rec.view;
    if (was?.estimated && was.state === state && was.from.key === a.place.key && was.to?.key === b?.place.key && was.departedAt === departedAt) return;

    const headcode = rec.headcode ?? headcodeOf(rec.id);
    const base = {
      id: rec.id,
      headcode,
      toc: rec.toc,
      operator: this.#operatorName(rec.toc, rec.schedule?.atoc),
      origin: rec.schedule?.origin,
      destination: rec.schedule?.destination,
      freight: NON_PASSENGER_CLASSES.has(headcode[0]),
      from: a.place,
      departedAt,
      delayMin: rec.view?.delayMin ?? last?.delayMin ?? 0,
      reportedAt: rec.view?.reportedAt ?? points[0].dep,
      topKmh: topKmhOf(rec),
      measuredKmh: rec.view?.measuredKmh,
      measuredSection: rec.view?.measuredSection,
      estimated: true,
    };
    if (b) {
      const runMs = Math.max(60_000, b.arr - a.dep);
      rec.view = {
        ...base,
        state: 'moving',
        to: b.place,
        runMs,
        motion: { startsStopped: a.stops, endsStopped: b.stops, ...railRates(headcode, rec.schedule) },
        speedKmh: capped(this.#speedKmh(a.place.key, b.place.key, runMs), base.topKmh),
      };
    } else {
      const toward = state === 'stopped' ? (end ? after : points[at + 1].place.key) : undefined;
      rec.view = { ...base, state, to: null, runMs: 0, speedKmh: 0, ...(toward && { toward }) };
    }
    rec.timing = undefined;
    this.#index(rec);
    this.#changed.add(rec.id);
    this.#removed.delete(rec.id);
  }

  /**
   * For a schedule that runs abroad: its stops that are placed, and whether
   * the last of them is where it ends. Null if it doesn't run abroad, or its
   * times there make no sense.
   */
  #abroadPlan(schedule: ScheduleInfo): AbroadPlan | null {
    if (!schedule.abroad) return null;
    let plan = this.#abroadPlans.get(schedule);
    if (plan === undefined) {
      const all = this.#timetable?.plannedStops?.(schedule.uid, schedule.date) ?? [];
      const stops = all.filter((p) => this.#locations.get(p.key) && (p.arr ?? p.dep) !== undefined);
      // Hours between two places is a time misread, not a train.
      const sane = stops.every((p, i) => i === 0 || (p.arr ?? p.dep)! - (stops[i - 1].dep ?? stops[i - 1].arr)! < MAX_LEG_ABROAD_MS);
      const final = all.findLast((p) => p.call) ?? all.at(-1);
      plan = sane && stops.some((p) => isAbroad(p.key)) ? { stops: stops.slice(0, stops.indexOf(final!) + 1 || stops.length), complete: stops.includes(final!) } : null;
      this.#abroadPlans.set(schedule, plan);
    }
    return plan;
  }

  #record(rec: TrainRecord, body: MovementBody, at: number, delayMin: number): void {
    const key = body.loc_stanox;
    if (!key) return;
    const arriving = body.event_type === 'ARRIVAL';
    const platform = body.platform?.trim() || undefined;
    const last = rec.history.at(-1);
    if (last?.key === key) {
      if (arriving) last.arr = at;
      else last.dep = at;
      last.delayMin = delayMin;
      if (platform) last.platform = platform;
      return;
    }
    const entry: HistoryEntry = {
      key,
      name: this.#locations.name(key) ?? key,
      arr: arriving ? at : undefined,
      dep: arriving ? undefined : at,
      pass: body.planned_event_type === 'PASS',
      delayMin,
      ...(platform && { platform }),
    };
    rec.history.push(entry);
    if (rec.history.length > MAX_HISTORY) rec.history.shift();
    // Only a run between consecutive reporting points: a report in between
    // may have gone missing, or the train been rerouted.
    if (last && rec.nextKey === key) this.#recordRun(rec, last, entry, at);
    this.#measure(rec, key, at);
  }

  /** How far off the run the train was drawn on was, now it reports at `key` (at TRUST's `at`, so `happened`). */
  #score(rec: TrainRecord, was: TrainView, key: string, at: number, happened: number, arrives: boolean): void {
    const t = rec.timing;
    // Only a run planned since the server started, not one brought back
    // across a restart (it may have ended while nobody was listening).
    if (!t || t.leg.to !== was.to?.key || key === was.from.key) return;
    if (key !== t.leg.to) {
      // Unless it already got there (and was drawn running on).
      if (rec.history.at(-1)?.key !== t.leg.to) this.#predictions.elsewhere(at);
      return;
    }
    // Against TRUST's time for getting there, half a minute after its stamp on
    // average (see ROUNDED_DOWN_MS); a single run is rough by up to that much.
    const offMs: ScoredRun['offMs'] = { shown: happened - (t.shownFrom + was.runMs), timetable: at - (t.from + t.timetableMs) };
    if (t.learnedMs !== undefined) offMs.learned = at - (t.from + t.learnedMs);
    const lengthM = this.#distance?.(was.from.key, key) ?? undefined;
    this.#predictions.add({ at, ranMs: happened - t.left, offMs, ...(lengthM && { lengthM }) });
    this.#placeSteps(rec, was, t, at, arrives);
  }

  /**
   * The berth steps the train made on the run it has just finished: first
   * scored (would putting it back on the last one with a learned place have
   * drawn it closer?), then learned. Only against the train describer's time
   * for getting there, and only learned with its time for leaving too, so a
   * place is not off by TRUST's rounding.
   */
  #placeSteps(rec: TrainRecord, was: TrainView, t: NonNullable<TrainRecord['timing']>, at: number, arrives: boolean): void {
    const places = this.#berthPlaces;
    const smart = this.#smart;
    const steps = this.#steps.get(rec.id);
    if (!places || !smart || !steps?.length || !was.motion) return;
    const lengthM = this.#distance?.(t.leg.from, t.leg.to);
    const from = this.#locations.get(t.leg.from);
    const to = this.#locations.get(t.leg.to);
    // A train that stops there but is first heard of leaving: its run would take in the stop.
    if (!lengthM || !from || !to || (t.leg.endsStopped && !arrives)) return;
    const stats = this.#berthStats.runs;
    stats.ended++;
    // For a train that stops there, an arrival is not its departure (nor the other way round).
    const start = smart.exactTime(steps, t.leg.from, t.fromArrives, t.from, !t.leg.startsStopped);
    const end = smart.exactTime(steps, t.leg.to, arrives, at, !t.leg.endsStopped);
    if (start !== undefined) stats.exactStart++;
    if (end === undefined) return;
    stats.exactEnd++;
    const left = start ?? t.from + ROUNDED_DOWN_MS;
    const made = steps.filter((s) => s.time > left + STEP_MARGIN_MS && s.time < end - STEP_MARGIN_MS).sort((a, b) => a.time - b.time);
    const areas = new Map<string, boolean>();
    const trusted = (area: string) => areas.get(area) ?? areas.set(area, this.#areaNear(area, from, to)).get(area)!;

    const offMs: ScoredRun['offMs'] = { shown: end - (t.shownFrom + was.runMs) };
    for (let i = made.length - 1; i >= 0; i--) {
      const s = made[i];
      // Not the step it got there by: that times the end, so it would score itself.
      if (!trusted(s.area) || smart.makesAt(s, t.leg.to)) continue;
      const share = places.place(berthKey(t.leg, s));
      if (share === undefined) continue;
      // There at that step, then on at the pace it was drawn at.
      offMs.fixed = end - (s.time + was.runMs - timeAtShare(lengthM, was.runMs, was.motion, share));
      break;
    }
    this.#berthPredictions.add({ at: end, ranMs: end - left, lengthM, offMs });

    if (start === undefined || end - start < MIN_PLACED_RUN_MS) return;
    for (const s of made) {
      if (trusted(s.area)) places.add(berthKey(t.leg, s), shareAt(lengthM, end - start, was.motion, s.time - start), at);
      else stats.untrustedSteps++;
    }
    stats.learned++;
  }

  /**
   * The describer's time, to the second, for the report a train is drawn
   * leaving by: from a step of its own that SMART says makes that report,
   * within the minute TRUST cut it down to. On its first report, the steps
   * with its headcode that no train on the map has yet are its own (see #index).
   */
  #exactStart(id: string, headcode: string, stanox: string, arrives: boolean, at: number, startsStopped: boolean): number | undefined {
    const own = this.#steps.get(id) ?? [];
    const steps = this.#indexedAs.has(id) ? own : [...own, ...(this.#unclaimed.get(headcode) ?? [])];
    if (!this.#fixing || !this.#smart || !steps.length) return undefined;
    // For a train that stops there, an arrival is not its departure (nor the other way round).
    const exact = this.#smart.exactTime(steps, stanox, arrives, at, !startsStopped);
    if (exact !== undefined) this.#berthStats.fixes.exactStarts++;
    return exact;
  }

  /**
   * A berth step a moving train has just made on the section it is drawn on.
   * If TRUST's report came before the step it left by, that step times its
   * leaving. Otherwise, where the step is learned to be: the train is put back
   * there (drawn as leaving that long before, at the same pace and shape of
   * run), and how far off it was drawn there is scored, against how far
   * TRUST's reports alone would have drawn it.
   */
  #fix(rec: TrainRecord, s: BerthStep): void {
    const v = rec.view;
    const t = rec.timing;
    const smart = this.#smart;
    const places = this.#berthPlaces;
    // Only drawn from where its run is timed from: not from before an unplaced junction.
    if (!smart || !places || v?.state !== 'moving' || !v.motion || !t || t.leg.from !== v.from.key || t.leg.to !== v.to?.key) return;
    const stats = this.#berthStats.fixes;
    if (this.#fixing && !t.exactLeft && t.fixedAt === undefined && smart.makesAt(s, t.leg.from)) {
      const exact = smart.exactTime([s], t.leg.from, t.fromArrives, t.from, !t.leg.startsStopped);
      if (exact !== undefined) {
        rec.view = { ...v, departedAt: exact };
        t.left = exact;
        t.shownFrom = exact;
        t.exactLeft = true;
        stats.lateStarts++;
        this.#changed.add(rec.id);
        return;
      }
    }
    if (s.time <= t.left + STEP_MARGIN_MS || s.time <= (t.fixedAt ?? -Infinity)) return;
    const share = places.place(berthKey(t.leg, s));
    const lengthM = share === undefined ? null : this.#distance?.(t.leg.from, t.leg.to);
    if (share === undefined || !lengthM) return;
    stats.steps++;
    // Further along than any train could have got since it left: not its step, or not on this run.
    const earliest = t.left - (t.exactLeft ? 0 : ROUNDED_DOWN_MS);
    if (share * lengthM > (MAX_KMH / 3.6) * ((s.time - earliest) / 1000)) {
      stats.tooFast++;
      return;
    }
    const motion = v.motion;
    // How far off it is drawn (easing off near the end, as the map draws it).
    const off = (from: number) => Math.abs(drawnShareAt(lengthM, v.runMs, motion, s.time - from) - share) * lengthM;
    const drawnM = off(v.departedAt);
    this.#stepErrors.add(s.time, drawnM, off(t.trustLeft), lengthM);
    if (!this.#fixing) return;
    // There on its plan: it then eases off near the end as before.
    const departedAt = s.time - timeAtShare(lengthM, v.runMs, motion, share);
    if (drawnM < MIN_FIX_M && Math.abs(departedAt - v.departedAt) < MIN_FIX_MS) return;
    rec.view = { ...v, departedAt };
    if (!smart.makesAt(s, t.leg.to)) t.shownFrom = departedAt;
    t.fixedAt = s.time;
    stats.moved++;
    this.#changed.add(rec.id);
  }

  /** Whether TD `area` could be where this train is: about its section (or where it stands). */
  #nearTrain(area: string, id: string): boolean {
    const v = this.#trains.get(id)?.view;
    // Before SMART is loaded, nothing to tell by.
    return !this.#smart || (v !== undefined && this.#areaNear(area, v.from, v.to));
  }

  /**
   * Whether TD `area` reaches the section from `a` to `b` (or the place `a`):
   * SMART ties it to either end, or to a place in the ellipse about them
   * reaching AREA_REACH_M past either end (or within AREA_REACH_M of `a`).
   */
  #areaNear(area: string, a: Place, b: Place | null): boolean {
    const smart = this.#smart;
    if (!smart) return false;
    if (smart.links(area, a.key) || (b && smart.links(area, b.key))) return true;
    let places = this.#areaPlaces.get(area);
    if (!places) {
      places = [];
      for (const key of smart.placesOf(area)) {
        const p = this.#locations.get(key);
        if (p) places.push(p);
      }
      this.#areaPlaces.set(area, places);
    }
    if (!b) return places.some((p) => metresBetween(p, a) <= AREA_REACH_M);
    const reach = metresBetween(a, b) + 2 * AREA_REACH_M;
    return places.some((p) => metresBetween(p, a) + metresBetween(p, b) <= reach);
  }

  /** Which trains on the map carry each headcode (not those terminated), for their berth steps. */
  #index(rec: TrainRecord): void {
    if (!this.#berthPlaces) return;
    const want = rec.view && rec.view.state !== 'terminated' ? rec.view.headcode : undefined;
    const had = this.#indexedAs.get(rec.id);
    if (had === want) return;
    if (had) this.#unindex(rec.id);
    if (!want) return;
    let ids = this.#byHeadcode.get(want);
    if (!ids) this.#byHeadcode.set(want, (ids = new Set()));
    ids.add(rec.id);
    this.#indexedAs.set(rec.id, want);
    // Its steps from just before it came onto the map, if nobody else could have made them.
    const waiting = this.#unclaimed.get(want);
    if (!waiting) return;
    this.#unclaimed.delete(want);
    const recent = waiting.filter((s) => s.time >= (rec.view?.reportedAt ?? 0) - UNCLAIMED_MS);
    if (ids.size !== 1 || !recent.length) return;
    this.#steps.set(rec.id, [...recent, ...(this.#steps.get(rec.id) ?? [])].sort((a, b) => a.time - b.time));
    this.#berthStats.steps.kept += recent.length;
  }

  #unindex(id: string): void {
    const had = this.#indexedAs.get(id);
    this.#steps.delete(id);
    if (!had) return;
    const ids = this.#byHeadcode.get(had);
    ids?.delete(id);
    if (!ids?.size) this.#byHeadcode.delete(had);
    this.#indexedAs.delete(id);
  }

  #trimSteps(id: string, before: number): void {
    const list = this.#steps.get(id);
    if (!list?.length || list[0].time >= before) return;
    const kept = list.filter((s) => s.time >= before);
    if (kept.length) this.#steps.set(id, kept);
    else this.#steps.delete(id);
  }

  /** How long the run from one reporting point to the next took, for that section's usual time. */
  #recordRun(rec: TrainRecord, prev: HistoryEntry, here: HistoryEntry, at: number): void {
    const t = rec.timing;
    // Under the leg it was planned as, so the next train planned so finds it.
    if (!this.#runTimes || !t || t.leg.from !== prev.key || t.leg.to !== here.key) return;
    this.#runTimes.add(t.leg, at - t.from, at);
  }

  /** Track distance over expected running time, km/h; nothing if that is faster than any GB train. */
  #speedKmh(fromKey: string, toKey: string, runMs: number): number | undefined {
    const m = this.#distance?.(fromKey, toKey);
    const kmh = m && runMs > 0 ? Math.round((m / (runMs / 1000)) * 3.6) : undefined;
    return kmh !== undefined && kmh <= MAX_KMH ? kmh : undefined;
  }

  /** Average speed between the last two placed reports, from their actual times. */
  #measure(rec: TrainRecord, key: string, at: number): void {
    if (!this.#distance || !this.#locations.get(key)) return;
    for (let i = rec.history.length - 2; i >= 0; i--) {
      const h = rec.history[i];
      if (!this.#locations.get(h.key)) continue;
      const left = h.dep ?? h.arr;
      if (left === undefined || at - left < MIN_MEASURE_MS) return;
      const m = this.#distance(h.key, key);
      const kmh = m ? Math.round((m / ((at - left) / 1000)) * 3.6) : 0;
      // Faster than any GB train means a bad report or a bad path.
      if (kmh > 0 && kmh <= MAX_KMH) rec.measured = { kmh, section: `${h.name} → ${this.#locations.name(key) ?? key}` };
      return;
    }
  }

  #remove(id: string | null | undefined): void {
    if (!id || !this.#trains.has(id)) return;
    const hadView = Boolean(this.#trains.get(id)?.view);
    this.#unindex(id);
    this.#trains.delete(id);
    this.#changed.delete(id);
    if (hadView) this.#removed.add(id);
  }

  // TRUST keeps reporting the train under the train_id it was activated with
  // (the new one only appears as current_train_id), so the record stays keyed
  // by that and only the displayed headcode changes.
  #changeIdentity(id: string | null | undefined, revisedId: string | null | undefined): void {
    const rec = id ? this.#trains.get(id) : undefined;
    if (!rec || !revisedId) return;
    rec.headcode = headcodeOf(revisedId);
    if (rec.view) {
      rec.view = { ...rec.view, headcode: rec.headcode, freight: NON_PASSENGER_CLASSES.has(rec.headcode[0]) };
      this.#index(rec);
      this.#changed.add(rec.id);
    }
  }
}

/** Great-circle distance in metres. */
function metresBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/** A report's planned time, with the same clock skew taken out as from its actual time. */
function plannedTime(body: MovementBody, receivedAt: number): number {
  if (!body.planned_timestamp) return NaN;
  const skew = Number(body.actual_timestamp) - trustTime(body.actual_timestamp, receivedAt);
  return Number(body.planned_timestamp) - (Number.isFinite(skew) ? skew : 0);
}

function delayOf(body: MovementBody): number {
  const minutes = Number(body.timetable_variation) || 0;
  if (body.variation_status === 'LATE') return minutes;
  if (body.variation_status === 'EARLY') return -minutes;
  return 0;
}
