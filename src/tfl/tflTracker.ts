// TfL rail lines (Underground, DLR, Overground, Elizabeth line) from TfL's
// open arrivals API.
//
// TfL publishes predictions, not positions: for each train, its upcoming
// stations and the seconds until it reaches each. The nearest prediction
// gives the next station; the line's station sequence gives the one before
// it; the time left, against the section's running time, says how far along
// the train is. Running speed comes from TfL's own predictions for the
// following sections when there are enough of them.
//
// timeToStation counts from the prediction's own timestamp, not from when it
// is fetched: predictions are often most of a minute old, and TfL serves them
// through a cache, so the same copy can come back on the next poll. Each is
// turned into the time TfL expects the train at the station, and the train is
// placed from that.
//
// Underground predictions also say where the train is ("At Oxford Circus",
// "Between Bond Street and Oxford Circus", "Left Bond Street"), from the
// signalling. That keeps a train at a station it is standing at, and running
// to one TfL has stopped predicting before the train got there; and when the
// text goes from "At" a station to having left it, it says when the train
// left. Each run from leaving one station to reaching the next is learned per
// section, and a section with enough of them is timed by its usual run rather
// than by speed; a train seen leaving is drawn from then, due between TfL's
// time for the next station and its departure plus the usual run. Where the
// text later shows a train was, against where it was being drawn then, is
// scored for the status. TFL_LOCATIONS=off draws from predictions alone
// (still learning and scoring).
//
// DLR predictions carry no train numbers, so DLR trains are inferred: a
// station whose soonest arrival (towards a given destination) is sooner than
// one section's running time has a train on the section before it. Inferred
// trains are matched to the previous poll's by position to keep their ids.

import type { FeedStatus } from '../feeds/feed.ts';
import type { LocationIndex, StationTable } from '../engine/locations.ts';
import type { PathService } from '../engine/paths.ts';
import type { TrainSource } from '../engine/source.ts';
import { tflRates } from '../engine/motion.ts';
import { PositionErrors, type PositionErrorSummary, type Sighting } from '../engine/predictionErrors.ts';
import { drawnShareAt } from '../engine/runProfile.ts';
import type { Leg, RunTimes } from '../engine/runTimes.ts';
import type { SearchStop } from '../engine/stationSearch.ts';
import { distanceM, lineLengthM, pointAlong, type LonLat } from '../engine/track.ts';
import type { StopDetail, TrainDetails } from '../engine/trainDetails.ts';
import type { TrainChanges, TrainView } from '../engine/trainStore.ts';
import type { TflLoads } from './loads.ts';
import { readLocation, StationNames, type TflLocation } from './location.ts';
import { tflStock } from './stock.ts';

export type TflMode = 'tube' | 'dlr' | 'overground' | 'elizabeth-line';

export interface TflData {
  lines: Record<string, { name: string; mode: TflMode; color: string; routes: string[][] }>;
  stations: StationTable;
}

/** The fields of a TfL /Line/{ids}/Arrivals prediction this uses. */
export interface TflPrediction {
  lineId: string;
  vehicleId?: string;
  naptanId: string;
  timeToStation: number; // seconds after `timestamp`
  towards?: string;
  destinationNaptanId?: string;
  destinationName?: string;
  platformName?: string;
  /** When TfL made the prediction. */
  timestamp?: string;
  /** `timestamp` plus `timeToStation`. */
  expectedArrival?: string;
  /** Where the train is, in words (Underground only): "At Oxford Circus Platform 2". */
  currentLocation?: string;
}

/** A prediction with the time (ms) TfL expects the train at the station. */
type Timed = TflPrediction & { due: number };

/** A line's disruption from TfL's status feed (closures, delays). */
export interface TflLineStatus {
  summary: string;
  reason?: string;
  /** No trains at all (closed or suspended), not just part of the line. */
  closed: boolean;
}

export interface TflOptions {
  pollMs?: number;
  statusPollMs?: number;
  appKey?: string;
  fetch?: typeof fetch;
  /** Typical train loads, for how busy a train usually is. */
  loads?: TflLoads | null;
  /** Where Underground runs between stations are learned, to time them by. */
  runTimes?: RunTimes | null;
  /** Draw Underground trains from TfL's location text too, not only its predictions (default true). */
  useLocations?: boolean;
}

/** What TfL's location text has shown of an Underground train. */
interface Seen {
  /** Where the text last put it, and when TfL made that prediction. */
  loc: TflLocation;
  ts: number;
  /** The station it was last seen to leave, and when it left (between two predictions). */
  left?: { key: string; at: number };
}

/** How the location text is being used: counts of trains drawn so (once per train per poll), since the start. */
export interface TflLocationStats {
  on: boolean;
  /** Standing at the station the text puts them at, where predictions alone would have them still running to it. */
  atStation: number;
  /** Still running to a station TfL stopped predicting before they got there. */
  stillApproaching: number;
  /** From when the text showed them leaving the station they are running from. */
  fromDeparture: number;
  /** Sections with runs learned, the runs kept, and the sections with enough of them to be timed by. */
  learned?: { sections: number; runs: number; timed: number };
  /** Where trains were drawn against where the text showed them arriving and leaving, and between the two where a train running the usual way would have been. */
  positions: PositionErrorSummary;
}

interface TflTrain {
  view: TrainView;
  /** Station keys in travel order, from the route's start to the destination. */
  route: string[];
  /** Index in `route` of the last station passed (or being stopped at). */
  here: number;
  expected: Map<string, number>;
  missed: number;
  /** The station TfL's platform (view.platform) is at: the one its prediction is for. */
  platformAt?: string;
  /** For matching inferred (DLR) trains between polls. */
  match?: { group: string; prev?: string; next: string };
  /** When TfL made the latest prediction it was placed from. */
  madeAt?: number;
  /** Underground: what the location text has shown. */
  seen?: Seen;
  /** Underground: how it was drawn over the last few polls, to score against where the text later shows it was. */
  history?: { now: number; view: TrainView }[];
}

/** The fields of a TfL /Line/{ids}/Status entry this uses. */
export interface TflLineStatusResponse {
  id: string;
  lineStatuses?: { statusSeverity: number; statusSeverityDescription: string; reason?: string }[];
}

/** A train's upcoming stops in travel order, with when (ms) it is due at each. */
type Chain = { key: string; due: number }[];

const API = 'https://api.tfl.gov.uk';
const USER_AGENT = 'every-train/0.1 (+https://github.com/simpleapples/every-train)';
// Fallback running speed (excluding stops) and station dwell per network.
const MODE_DEFAULTS: Record<TflMode, { speedKmh: number; dwellS: number }> = {
  tube: { speedKmh: 40, dwellS: 30 },
  dlr: { speedKmh: 35, dwellS: 25 },
  overground: { speedKmh: 50, dwellS: 40 },
  'elizabeth-line': { speedKmh: 60, dwellS: 45 },
};
// Time lost accelerating and braking on each section.
const START_STOP_S = 20;
const AT_STATION_S = 20;
// Trains missing from this many polls in a row are dropped (they have
// usually gone out of service).
const MAX_MISSED = 2;
// Longest a train is shown waiting at the station its trip starts from.
const MAX_WAIT_AT_START_S = 300;
// The location text changes only with each new prediction, about 40 s apart.
// A change seen across a longer gap is too rough to time a departure or an
// arrival by.
const MAX_SIGHTING_GAP_MS = 60_000;
// A run between neighbouring stations outside these is not one to learn from
// (a train held, or a sighting missed).
const MIN_RUN_MS = 20_000;
const MAX_RUN_MS = 10 * 60_000;
// Runs scored on the way: up to this long and this far.
const MAX_SCORED_RUN_MS = 5 * 60_000;
const MAX_SCORED_RUN_M = 8000;
// How long back each train's drawn positions are kept, for scoring: a whole
// scored run, and the most the text can be behind.
const HISTORY_MS = MAX_SCORED_RUN_MS + 2 * 60_000;
// TfL status severities: good service and notices that are not disruptions
// (no issues, information, exit only, no step-free access).
const NOT_DISRUPTED = new Set([10, 18, 19, 12, 13]);
// Closed, suspended, planned closure, not running, service closed.
const WHOLE_LINE_CLOSED = new Set([1, 2, 4, 16, 20]);

export class TflTracker implements TrainSource {
  readonly name = 'tfl';
  #data: TflData;
  #locations: LocationIndex;
  /** Each line is routed only on its own track. */
  #paths: (lineId: string) => PathService;
  #opts: TflOptions;
  #trains = new Map<string, TflTrain>();
  #changed = new Set<string>();
  #removed = new Set<string>();
  #timer?: NodeJS.Timeout;
  #statusTimer?: NodeJS.Timeout;
  #status: FeedStatus = { connected: false, detail: 'not started' };
  #lineStatus: Record<string, TflLineStatus> = {};
  #nextInferredId = 1;
  #names: StationNames;
  #useLocations: boolean;
  #neighbours = new Set<string>();
  #errors = new PositionErrors();
  #used = { atStation: 0, stillApproaching: 0, fromDeparture: 0 };

  constructor(data: TflData, locations: LocationIndex, paths: (lineId: string) => PathService, opts: TflOptions = {}) {
    this.#data = data;
    this.#locations = locations;
    this.#paths = paths;
    this.#opts = opts;
    this.#names = new StationNames(data);
    this.#useLocations = opts.useLocations ?? true;
    for (const [lineId, line] of Object.entries(data.lines)) {
      for (const r of line.routes) {
        for (let i = 1; i < r.length; i++) {
          this.#neighbours.add(`${lineId}|${r[i - 1]}|${r[i]}`);
          this.#neighbours.add(`${lineId}|${r[i]}|${r[i - 1]}`);
        }
      }
    }
  }

  start(): void {
    void this.#poll();
    void this.#pollLineStatus();
    this.#timer = setInterval(() => void this.#poll(), this.#opts.pollMs ?? 30_000);
    this.#statusTimer = setInterval(() => void this.#pollLineStatus(), this.#opts.statusPollMs ?? 5 * 60_000);
  }

  stop(): void {
    clearInterval(this.#timer);
    clearInterval(this.#statusTimer);
  }

  /** Feed health, plus the lines that are disrupted (a line closed for the day has few or no trains). */
  status(): FeedStatus & { trains: number; lines: Record<string, TflLineStatus>; locations: TflLocationStats } {
    return { ...this.#status, trains: this.#trains.size, lines: this.#lineStatus, locations: this.locationStats(Date.now()) };
  }

  /** How the Underground's location text is used, and how far from where it showed them trains were drawn. */
  locationStats(now: number): TflLocationStats {
    return {
      on: this.#useLocations,
      ...this.#used,
      ...(this.#opts.runTimes && { learned: this.#opts.runTimes.stats }),
      positions: this.#errors.summary(now),
    };
  }

  async #pollLineStatus(): Promise<void> {
    const lines = Object.keys(this.#data.lines).join(',');
    const key = this.#opts.appKey ? `?app_key=${encodeURIComponent(this.#opts.appKey)}` : '';
    try {
      const res = await (this.#opts.fetch ?? fetch)(`${API}/Line/${lines}/Status${key}`, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) return;
      this.setLineStatus((await res.json()) as TflLineStatusResponse[]);
    } catch {
      // Keep the last known status; arrivals carry on without it.
    }
  }

  /** Takes TfL's /Line/{ids}/Status response; each line keeps its worst current status. */
  setLineStatus(response: TflLineStatusResponse[]): void {
    const out: Record<string, TflLineStatus> = {};
    for (const line of response) {
      if (!line || !this.#data.lines[line.id]) continue;
      const worst = (line.lineStatuses ?? [])
        .filter((s) => !NOT_DISRUPTED.has(s.statusSeverity))
        .sort((a, b) => a.statusSeverity - b.statusSeverity)[0];
      if (!worst) continue;
      out[line.id] = {
        summary: worst.statusSeverityDescription,
        reason: worst.reason?.trim() || undefined,
        closed: WHOLE_LINE_CLOSED.has(worst.statusSeverity),
      };
    }
    this.#lineStatus = out;
  }

  snapshot(): TrainView[] {
    return [...this.#trains.values()].map((t) => t.view);
  }

  drainChanges(): TrainChanges {
    const upserts = [...this.#changed].flatMap((id) => this.#trains.get(id)?.view ?? []);
    const removals = [...this.#removed];
    this.#changed.clear();
    this.#removed.clear();
    return { upserts, removals };
  }

  async #poll(): Promise<void> {
    const lines = Object.keys(this.#data.lines).join(',');
    const key = this.#opts.appKey ? `?app_key=${encodeURIComponent(this.#opts.appKey)}` : '';
    try {
      const res = await (this.#opts.fetch ?? fetch)(`${API}/Line/${lines}/Arrivals${key}`, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const predictions = (await res.json()) as TflPrediction[];
      this.update(predictions, Date.now());
      this.#status = { connected: true, detail: `${this.#trains.size} trains from TfL` };
    } catch (err) {
      this.#status = { connected: false, detail: `TfL arrivals: ${(err as Error).message}` };
    }
  }

  /** Replaces the train list with one built from a full set of predictions. */
  update(predictions: TflPrediction[], now: number): void {
    const byVehicle = new Map<string, Timed[]>();
    const anonymous = new Map<string, Timed[]>();
    for (const p of predictions) {
      if (!p || !this.#data.lines[p.lineId] || !this.#locations.get(p.naptanId)) continue;
      const timed = { ...p, due: dueAt(p, now) };
      const vehicle = p.vehicleId?.trim();
      if (vehicle && !/^0+$/.test(vehicle)) push(byVehicle, `TFL-${p.lineId}-${vehicle}`, timed);
      else if (this.#data.lines[p.lineId].mode === 'dlr') push(anonymous, p.lineId, timed);
      // Other predictions without a train number cannot be tied to a train.
    }

    const fresh = new Map<string, TflTrain>();
    for (const [id, list] of byVehicle) {
      const train = this.#fromVehicle(id, list, now);
      if (train) fresh.set(id, train);
    }
    for (const [lineId, list] of anonymous) {
      for (const [id, train] of this.#inferTrains(lineId, list, now)) fresh.set(id, train);
    }

    for (const [id, train] of fresh) {
      this.#trains.set(id, train);
      this.#changed.add(id);
      this.#removed.delete(id);
    }
    for (const [id, train] of this.#trains) {
      if (fresh.has(id)) continue;
      // Inferred trains have no identity to wait for; drop them at once.
      if (!train.match && ++train.missed < MAX_MISSED) continue;
      this.#trains.delete(id);
      this.#changed.delete(id);
      this.#removed.add(id);
    }
  }

  /** Its stops for station search: TfL's predicted arrival at each one still to come. */
  searchStops(trainId: string): SearchStop[] {
    const train = this.#trains.get(trainId);
    if (!train) return [];
    const { view, route, here } = train;
    const paths = this.#paths(view.line!);
    const platform = platformNumber(view.platform);
    return route.map((key, i) => {
      const standing = i === here && view.state !== 'moving';
      // Standing at a station TfL no longer predicts: it is there now.
      const expected = train.expected.get(key) ?? (standing ? Date.now() : undefined);
      return {
        key, name: paths.place(key)?.name ?? key, call: true, arr: expected, expected, passed: i < here || (i === here && !standing), here: standing,
        ...(platform && key === train.platformAt && { platform }),
      };
    });
  }

  describe(trainId: string): TrainDetails | undefined {
    const train = this.#trains.get(trainId);
    if (!train) return undefined;
    const { view, route, here } = train;
    const paths = this.#paths(view.line!);
    const platform = platformNumber(view.platform);
    const stops: StopDetail[] = route.map((key, i) => {
      const place = paths.place(key);
      let status: StopDetail['status'] = i <= here ? 'passed' : 'upcoming';
      if (i === here && view.state !== 'moving') status = 'current';
      return {
        key,
        name: place?.name ?? key,
        call: true,
        status,
        lat: place?.lat,
        lon: place?.lon,
        expectedArr: train.expected.get(key),
        ...(platform && key === train.platformAt && { platform }),
      };
    });
    const pathBehind: LonLat[] = [];
    const pathAhead: LonLat[] = [];
    for (let i = 1; i < route.length; i++) {
      const seg = paths.between(route[i - 1], route[i]);
      if (!seg) continue;
      const target = i <= here ? pathBehind : pathAhead;
      const last = target.at(-1);
      target.push(...(last && last[0] === seg[0][0] && last[1] === seg[0][1] ? seg.slice(1) : seg));
    }
    return {
      train: view,
      timetabled: true,
      stops,
      previous: stops.slice(0, here + 1).findLast((s) => s.status === 'passed'),
      current: stops.find((s) => s.status === 'current'),
      next: stops.find((s) => s.status === 'upcoming'),
      pathBehind,
      pathAhead,
      service: tflStock(view.line!),
      // The section it is on, or about to leave.
      load: this.#opts.loads?.estimate(view.line!, view.from.key, view.to?.key ?? route[here + 1] ?? '', Date.now()),
    };
  }

  // ---- Trains with train numbers ----

  #fromVehicle(id: string, list: Timed[], now: number): TflTrain | null {
    const lineId = list[0].lineId;
    const line = this.#data.lines[lineId];
    // TfL serves arrivals through a cache, and now and then an older copy
    // comes back: the train stays where the newer one put it.
    const prev = this.#trains.get(id);
    const madeAt = Math.max(...list.map((p) => Date.parse(p.timestamp ?? '')).filter(Number.isFinite));
    if (prev?.madeAt !== undefined && madeAt < prev.madeAt) return { ...prev, missed: 0 };
    // One prediction per station, soonest first.
    const upcoming: Timed[] = [];
    const seen = new Set<string>();
    for (const p of [...list].sort((a, b) => a.due - b.due)) {
      if (seen.has(p.naptanId)) continue;
      seen.add(p.naptanId);
      upcoming.push(p);
    }
    const next = upcoming[0];
    if (!next) return null;

    // The route (branch) and direction that best fit the predicted stops.
    let best: { ordered: string[]; at: number; score: number } | null = null;
    for (const r of line.routes) {
      if (!r.includes(next.naptanId)) continue;
      for (const ordered of [r, [...r].reverse()]) {
        const at = ordered.indexOf(next.naptanId);
        let score = 0;
        let pos = at;
        for (const p of upcoming.slice(1)) {
          const j = ordered.indexOf(p.naptanId, pos + 1);
          if (j < 0) continue;
          score++;
          pos = j;
        }
        if (next.destinationNaptanId && ordered.indexOf(next.destinationNaptanId, at) >= 0) score += 2;
        // A previous station must exist to place the train between two stops.
        if (at > 0) score += 0.5;
        if (!best || score > best.score) best = { ordered, at, score };
      }
    }
    const ordered = best?.ordered ?? [next.naptanId];
    let at = best?.at ?? 0;

    // Predictions in route order from the next station on.
    let chain: Chain = [];
    const dueOf = new Map(upcoming.map((p) => [p.naptanId, p.due]));
    for (let k = at; k < ordered.length; k++) {
      const due = dueOf.get(ordered[k]);
      if (due !== undefined && (!chain.length || due > chain[chain.length - 1].due)) chain.push({ key: ordered[k], due });
    }

    // Overground and Elizabeth line ids are trips, and TfL lists trips that
    // start up to two hours from now, often with a stray "due now" at the
    // first station. A gap no train could take between two stops means the
    // stops before it are not real; start from the stop after it.
    const { speedKmh, dwellS } = MODE_DEFAULTS[line.mode];
    const runS = (a: string, b: string) => this.#lengthM(lineId, a, b) / (speedKmh / 3.6) + START_STOP_S;
    for (let k = chain.length - 1; k > 0; k--) {
      if ((chain[k].due - chain[k - 1].due) / 1000 > 2 * runS(chain[k - 1].key, chain[k].key) + dwellS + 300) {
        chain = chain.slice(k);
        at = ordered.indexOf(chain[0].key, at);
        break;
      }
    }
    // A train that cannot reach its next stop that soon is not running yet
    // (a later trip, or one laying over at the terminus).
    const soonest = ((chain[0]?.due ?? next.due) - now) / 1000;
    const limitS = at > 0 ? 1.5 * runS(ordered[at - 1], ordered[at]) + dwellS + 180 : MAX_WAIT_AT_START_S;
    if (soonest > limitS) return null;
    let read: { loc: TflLocation; ts: number } | undefined;
    let sighting: Seen | undefined;
    if (line.mode === 'tube') {
      // A slip reading the text must not take the train, or the feed, with it.
      try {
        read = readLocation(this.#names, lineId, list);
        sighting = this.#sight(lineId, read, prev);
      } catch {
        read = undefined;
        sighting = prev?.seen;
      }
    }
    // The text is drawn from only when it came with these predictions.
    const fresh = read && sighting && sighting.ts === read.ts ? sighting : undefined;
    const train = this.#makeTrain(id, lineId, ordered, at, chain, next, now, fresh, prev);
    if (Number.isFinite(madeAt)) train.madeAt = madeAt;
    if (sighting) {
      train.seen = sighting;
      train.history = [...(prev?.history ?? []).filter((h) => now - h.now <= HISTORY_MS), { now, view: train.view }];
    }
    return train;
  }

  // ---- Underground location text ----

  /**
   * Where TfL's text says the train is. When that has changed since the last
   * prediction, it has left a station or reached one somewhere between the
   * two: that is scored against where it was drawn then, and a run from one
   * station to the next is learned.
   */
  #sight(lineId: string, read: { loc: TflLocation; ts: number } | undefined, prev: TflTrain | undefined): Seen | undefined {
    const was = prev?.seen;
    // Nothing new: no text, or the same (cached) prediction again.
    if (!read || !Number.isFinite(read.ts) || (was && read.ts <= was.ts)) return was;
    const { loc, ts } = read;
    const seen: Seen = { loc, ts, left: was?.left };
    if (!was || !prev || ts - was.ts > MAX_SIGHTING_GAP_MS) return seen;
    const at = (was.ts + ts) / 2;
    if (was.loc.kind === 'at' && (loc.kind === 'left' || loc.kind === 'between') && loc.from === was.loc.station) {
      seen.left = { key: was.loc.station, at };
      this.#score(prev, 'depart', was.loc.station, at);
    }
    if (loc.kind === 'at' && (was.loc.kind === 'between' || was.loc.kind === 'approaching') && was.loc.to === loc.station) {
      this.#score(prev, 'arrive', loc.station, at);
      const left = seen.left;
      const ms = left ? at - left.at : NaN;
      if (left && this.#neighbours.has(`${lineId}|${left.key}|${loc.station}`) && ms >= MIN_RUN_MS && ms <= MAX_RUN_MS) {
        this.#opts.runTimes?.add(legOf(lineId, left.key, loc.station), ms, at);
        this.#scoreRun(prev, lineId, left, loc.station, at);
      }
      seen.left = undefined;
    }
    return seen;
  }

  /** Where the train was drawn at `t`, by the view from the poll before then. */
  #drawnAt(train: TflTrain, t: number): LonLat | undefined {
    const h = train.history?.findLast((x) => x.now <= t);
    if (!h || t - h.now > MAX_SIGHTING_GAP_MS + 10_000) return undefined;
    const v = h.view;
    if (v.state !== 'moving' || !v.to || !v.motion) return [v.from.lon, v.from.lat];
    const line = this.#paths(v.line!).between(v.from.key, v.to.key) ?? [[v.from.lon, v.from.lat], [v.to.lon, v.to.lat]];
    const lengthM = lineLengthM(line);
    return pointAlong(line, drawnShareAt(lengthM, v.runMs, v.motion, t - v.departedAt) * lengthM);
  }

  #score(train: TflTrain, kind: Sighting, station: string, at: number): void {
    const drawn = this.#drawnAt(train, at);
    const place = this.#paths(train.view.line!).place(station);
    if (drawn && place) this.#errors.add(kind, at, distanceM(drawn, [place.lon, place.lat]) / 1000);
  }

  /** On the way: where a train running the usual way between those times would have been, a quarter, half and three quarters through. */
  #scoreRun(train: TflTrain, lineId: string, left: { key: string; at: number }, to: string, arrivedAt: number): void {
    const runMs = arrivedAt - left.at;
    const line = this.#paths(lineId).between(left.key, to);
    if (!line || runMs > MAX_SCORED_RUN_MS) return;
    const lengthM = lineLengthM(line);
    if (lengthM > MAX_SCORED_RUN_M) return;
    const motion = { startsStopped: true, endsStopped: true, ...tflRates('tube') };
    for (const f of [0.25, 0.5, 0.75]) {
      const t = left.at + f * runMs;
      const drawn = this.#drawnAt(train, t);
      if (!drawn) continue;
      const real = pointAlong(line, drawnShareAt(lengthM, runMs, motion, t - left.at) * lengthM);
      this.#errors.add('midRun', t, distanceM(drawn, real) / 1000);
    }
  }

  /** The usual run (s) between neighbouring stations, once enough have been seen. */
  #learnedS(lineId: string, from: string, to: string): number | undefined {
    if (!this.#useLocations) return undefined;
    const ms = this.#opts.runTimes?.estimate(legOf(lineId, from, to))?.ms;
    return ms === undefined || ms < MIN_RUN_MS ? undefined : ms / 1000;
  }

  // ---- DLR: trains inferred from per-station predictions ----

  #inferTrains(lineId: string, list: Timed[], now: number): Map<string, TflTrain> {
    const line = this.#data.lines[lineId];
    const defaults = MODE_DEFAULTS[line.mode];
    // station -> destination -> arrivals, soonest first
    const arrivals = new Map<string, Map<string, Timed[]>>();
    for (const p of list) {
      const dest = p.destinationNaptanId ?? '';
      const byDest = arrivals.get(p.naptanId) ?? new Map<string, Timed[]>();
      push(byDest, dest, p);
      arrivals.set(p.naptanId, byDest);
    }
    for (const byDest of arrivals.values()) for (const ps of byDest.values()) ps.sort((a, b) => a.due - b.due);

    const found: { group: string; ordered: string[]; at: number; chain: Chain; meta: Timed }[] = [];
    const seenSections = new Set<string>();
    for (const r of line.routes) {
      for (const ordered of [r, [...r].reverse()]) {
        for (let i = 1; i < ordered.length; i++) {
          const prev = ordered[i - 1], station = ordered[i];
          for (const [dest, ps] of arrivals.get(station) ?? []) {
            const destIdx = ordered.indexOf(dest, i);
            if (destIdx < 0) continue;
            const first = ps[0];
            const runS = this.#lengthM(lineId, prev, station) / (defaults.speedKmh / 3.6) + START_STOP_S;
            if ((first.due - now) / 1000 > runS + AT_STATION_S) continue;
            const section = `${prev}>${station}|${dest}`;
            if (seenSections.has(section)) continue;
            seenSections.add(section);
            // Follow the same train down the line: at each later station, the
            // first arrival after it reached the one before.
            const chain: Chain = [{ key: station, due: first.due }];
            for (let k = i + 1; k <= destIdx; k++) {
              const later = arrivals.get(ordered[k])?.get(dest)?.find((p) => p.due > chain[chain.length - 1].due + 10_000);
              if (!later) break;
              chain.push({ key: ordered[k], due: later.due });
            }
            found.push({ group: `${lineId}|${dest}`, ordered, at: i, chain, meta: first });
          }
        }
      }
    }

    // Keep ids stable: a train seen before now has the same next station, or
    // the next station has become its previous one.
    const previous = [...this.#trains.entries()].filter(([, t]) => t.match?.group.startsWith(`${lineId}|`));
    const taken = new Set<string>();
    const out = new Map<string, TflTrain>();
    for (const f of found) {
      const next = f.ordered[f.at];
      const prev = f.ordered[f.at - 1];
      const same = previous.find(([id, t]) => !taken.has(id) && t.match!.group === f.group && t.match!.next === next)
        ?? previous.find(([id, t]) => !taken.has(id) && t.match!.group === f.group && t.match!.next === prev);
      const id = same?.[0] ?? `TFL-${lineId}-inferred-${this.#nextInferredId++}`;
      taken.add(id);
      const train = this.#makeTrain(id, lineId, f.ordered, f.at, f.chain, f.meta, now);
      train.match = { group: f.group, prev, next };
      out.set(id, train);
    }
    return out;
  }

  // ---- Shared ----

  #lengthM(lineId: string, a: string, b: string): number {
    const path = this.#paths(lineId).between(a, b);
    if (path) return lineLengthM(path);
    const pa = this.#locations.get(a), pb = this.#locations.get(b);
    return pa && pb ? distanceM([pa.lon, pa.lat], [pb.lon, pb.lat]) : 0;
  }

  /**
   * Running speed (m/s, excluding stops) implied by TfL's predicted times
   * between the next few stations, or null if there are too few.
   */
  #predictedSpeed(lineId: string, chain: Chain, dwellS: number): number | null {
    let dist = 0, time = 0;
    for (let i = 1; i < chain.length && i <= 4; i++) {
      const running = (chain[i].due - chain[i - 1].due) / 1000 - dwellS - START_STOP_S;
      if (running < 15) continue;
      dist += this.#lengthM(lineId, chain[i - 1].key, chain[i].key);
      time += running;
    }
    if (time < 45) return null;
    // Keep within what these railways can do (15–160 km/h).
    return Math.min(44, Math.max(4, dist / time));
  }

  #makeTrain(id: string, lineId: string, ordered: string[], at: number, chain: Chain, meta: TflPrediction, now: number, seen?: Seen, prev?: TflTrain): TflTrain {
    const line = this.#data.lines[lineId];
    const defaults = MODE_DEFAULTS[line.mode];
    const speed = this.#predictedSpeed(lineId, chain, defaults.dwellS) ?? defaults.speedKmh / 3.6;
    let route = ordered;
    const destIdx = meta.destinationNaptanId ? route.indexOf(meta.destinationNaptanId, at) : -1;
    if (destIdx >= 0) route = route.slice(0, destIdx + 1);

    const paths = this.#paths(lineId);
    const nextPlace = paths.place(route[at])!;
    const prevKey = at > 0 ? route[at - 1] : undefined;
    const prevPlace = prevKey ? paths.place(prevKey) : undefined;
    // When it is due at the next station, and seconds from now until then.
    const due = chain[0]?.due ?? now;
    const tts = Math.max(0, (due - now) / 1000);
    // Only Underground train numbers are short and meaningful; Overground and
    // Elizabeth line ids are long trip references, and DLR ones are made up.
    const vehicle = line.mode === 'tube' ? id.slice(`TFL-${lineId}-`.length) : '';
    const base = {
      id,
      headcode: vehicle,
      toc: 'TfL',
      operator: lineLabel(line.name, line.mode),
      freight: false,
      delayMin: 0,
      platform: meta.platformName?.trim() || undefined,
      reportedAt: Date.parse(meta.timestamp ?? '') || now,
      mode: line.mode,
      line: lineId,
      color: line.color,
      destination: stationName(meta.destinationName ?? meta.towards),
    };

    const expected = new Map(chain.map((c) => [c.key, c.due]));
    const runSOf = (a: string, b: string) => this.#learnedS(lineId, a, b) ?? this.#lengthM(lineId, a, b) / speed + START_STOP_S;
    const stoppedAt = (i: number): TflTrain => ({
      view: { ...base, state: 'stopped', from: paths.place(route[i])!, to: null, departedAt: now, runMs: 0, speedKmh: 0, toward: route[i + 1] },
      route, here: i, expected, missed: 0, platformAt: meta.naptanId,
    });
    // From route[i - 1] to route[i], due there at `due`: from when the text
    // showed it leaving, if it did, and due between TfL's time and that plus
    // the section's usual run.
    const runningTo = (i: number, due: number): TflTrain | undefined => {
      const from = route[i - 1], to = route[i];
      const fromPlace = paths.place(from), toPlace = paths.place(to);
      if (!fromPlace || !toPlace) return undefined;
      const runS = runSOf(from, to);
      const left = seen?.left?.key === from ? seen.left.at : undefined;
      const usual = this.#learnedS(lineId, from, to);
      const arrive = left !== undefined && usual !== undefined ? (due + left + usual * 1000) / 2 : due;
      let departedAt = Math.min(now, arrive - runS * 1000), runMs = runS * 1000;
      if (left !== undefined && arrive - left > 0.5 * runMs && arrive - left < 3 * runMs) {
        departedAt = left;
        runMs = arrive - left;
        this.#used.fromDeparture++;
      }
      const lengthM = this.#lengthM(lineId, from, to);
      return {
        view: {
          ...base, state: 'moving', from: fromPlace, to: toPlace, departedAt, runMs,
          motion: { startsStopped: true, endsStopped: true, ...tflRates(line.mode) },
          speedKmh: Math.round((lengthM / (runMs / 1000)) * 3.6),
        },
        route, here: i - 1, expected, missed: 0, platformAt: meta.naptanId,
      };
    };
    // The location text (`seen` comes only when it came with these predictions).
    const loc = this.#useLocations ? seen?.loc : undefined;
    if (loc) {
      const nextKey = route[at];
      if (loc.kind === 'at' && loc.station === nextKey) {
        if (tts > AT_STATION_S && prevPlace) this.#used.atStation++;
        return stoppedAt(at);
      }
      // TfL no longer predicts the station it is still running to.
      const to = loc.kind === 'between' || loc.kind === 'approaching' ? loc.to : undefined;
      if (prevKey && to === prevKey && at >= 2) {
        const arriving = Math.max(now, prev?.expected.get(prevKey) ?? now);
        const train = runningTo(at - 1, arriving);
        if (train) {
          this.#used.stillApproaching++;
          expected.set(prevKey, arriving);
          return train;
        }
      }
      if (prevKey && ((loc.kind === 'left' && loc.from === prevKey) || (loc.kind === 'between' && loc.from === prevKey && loc.to === nextKey) || (loc.kind === 'approaching' && loc.to === nextKey))) {
        const train = runningTo(at, due);
        if (train) return train;
      }
    }

    let view: TrainView;
    let here: number;
    if (tts <= AT_STATION_S || !prevPlace) {
      view = { ...base, state: 'stopped', from: nextPlace, to: null, departedAt: now, runMs: 0, speedKmh: 0, toward: route[at + 1] };
      here = at;
    } else {
      const lengthM = this.#lengthM(lineId, prevKey!, route[at]);
      const runS = runSOf(prevKey!, route[at]);
      if (tts > runS + AT_STATION_S) {
        // Still standing at (or held outside) the previous station.
        view = { ...base, state: 'stopped', from: prevPlace, to: null, departedAt: now, runMs: 0, speedKmh: 0, toward: route[at] };
      } else {
        view = {
          ...base,
          state: 'moving',
          from: prevPlace,
          to: nextPlace,
          // Counted back from when it is due, so the same prediction polled
          // again times it the same. One with more time than the section
          // needs is just leaving.
          departedAt: Math.min(now, due - runS * 1000),
          runMs: runS * 1000,
          // Timed from one station to the next, stopping at both.
          motion: { startsStopped: true, endsStopped: true, ...tflRates(line.mode) },
          // Average over the section, including speeding up and slowing down.
          speedKmh: Math.round((lengthM / runS) * 3.6),
        };
      }
      here = at - 1;
    }

    return { view, route, here, expected, missed: 0, platformAt: meta.naptanId };
  }
}

/**
 * When (ms) TfL expects the train at the station. timeToStation counts from
 * the prediction's timestamp, which can be a minute or more before `now`.
 */
function dueAt(p: TflPrediction, now: number): number {
  return Date.parse(p.timestamp ?? '') + p.timeToStation * 1000
    || Date.parse(p.expectedArrival ?? '')
    || now + p.timeToStation * 1000;
}

/** An Underground section, for learning its runs: stopping at both ends. */
function legOf(lineId: string, from: string, to: string): Leg {
  return { from, to, profile: `tfl:${lineId}`, startsStopped: true, endsStopped: true };
}

function push<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/** TfL's "Westbound - Platform 1" as "1"; nothing for "Platform Unknown" or no number. */
export function platformNumber(name: string | undefined): string | undefined {
  const m = /\bplatform\s+([0-9]+[a-z]?)\b/i.exec(name ?? '');
  return m?.[1].toUpperCase();
}

function lineLabel(name: string, mode: TflMode): string {
  if (mode === 'dlr' || /line$/i.test(name)) return name;
  return `${name} line`;
}

function stationName(name: string | undefined): string | undefined {
  // TfL's placeholders when a train's destination is not known.
  if (!name || /^(check front of train|unknown)$/i.test(name.trim())) return undefined;
  return name.replace(/ (Underground|DLR|Rail) Station$/, '').replace(/ \(.*Line\)$/i, '').trim() || undefined;
}
