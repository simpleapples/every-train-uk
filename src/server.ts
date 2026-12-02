// Entry point. FEED=demo (default) runs simulated services; FEED=nrod
// connects to Network Rail's live TRUST feed.

import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createApp } from './app.ts';
import { LocationIndex, type StanoxTable, type StationTable, type TimingPointTable } from './engine/locations.ts';
import { PathService } from './engine/paths.ts';
import type { TrainSource } from './engine/source.ts';
import { lineLengthM, TrackNetwork, type TrackJson } from './engine/track.ts';
import { searchByStation, stationsNamed, type SearchStop } from './engine/stationSearch.ts';
import { describeTrain } from './engine/trainDetails.ts';
import { RunTimes, type RunTimesState } from './engine/runTimes.ts';
import { BerthPlaces, type BerthPlacesState } from './engine/berthPlaces.ts';
import { Smart, type SmartRow } from './engine/smart.ts';
import { type OperatorNameFn, type StoreState, TrainStore, type TrainView } from './engine/trainStore.ts';
import { DemoFeed } from './feeds/demoFeed.ts';
import { OPERATORS } from './feeds/demoNetwork.ts';
import type { Feed, PlannedStop } from './feeds/feed.ts';
import { NrodFeed, type NrodOptions } from './feeds/nrodFeed.ts';
import { VstpFeed } from './feeds/vstpFeed.ts';
import { TdFeed } from './feeds/tdFeed.ts';
import { type Credentials, fetchCorpus, fetchSmart } from './feeds/nrodFiles.ts';
import { operatorName as liveOperatorName, TFL_RUN_TOCS } from './feeds/tocCodes.ts';
import { keepTimetable } from './schedule/keeper.ts';
import type { Timetable, VstpSchedule } from './schedule/timetable.ts';
import { TflLoads } from './tfl/loads.ts';
import { type TflData, TflTracker } from './tfl/tflTracker.ts';

try { process.loadEnvFile(); } catch { /* no .env file */ }

const env = process.env;
const port = Number(env.PORT ?? 3000);
const feedKind = env.FEED ?? 'demo';
// Live mode keeps the downloaded timetable, CORPUS and its trains here, and
// both modes the Underground's learned run times, so a restart (or a new
// container on the same volume) carries on where it was.
const stateDir = resolve(env.STATE_DIR ?? fileURLToPath(new URL('../state', import.meta.url)));
const SAVE_EVERY_MS = 30_000;
// Section run times change slowly and the file is larger.
const SAVE_RUN_TIMES_EVERY_MS = 5 * 60_000;
// Berth places more so (tens of MB once the network is learned).
const SAVE_BERTHS_EVERY_MS = 15 * 60_000;
// SMART changes when lines are resignalled: downloaded again once a week.
const SMART_MAX_AGE_MS = 7 * 24 * 60 * 60_000;

function loadJson<T>(rel: string, hint: string): T {
  try {
    return JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8')) as T;
  } catch {
    console.error(`Missing ${rel.replace('../', '')}. ${hint}`);
    process.exit(1);
  }
}

/** STANOX codes: from `npm run data:corpus`, a previous download, or Network Rail now. */
async function loadStanox(creds: Credentials): Promise<StanoxTable> {
  const saved = [fileURLToPath(new URL('../data/stanox.json', import.meta.url)), join(stateDir, 'stanox.json')].find((f) => existsSync(f));
  if (saved) return JSON.parse(readFileSync(saved, 'utf8')) as StanoxTable;
  console.log('Downloading CORPUS location codes…');
  const stanox = await fetchCorpus(creds);
  mkdirSync(stateDir, { recursive: true });
  writeFileSync(join(stateDir, 'stanox.json'), JSON.stringify(stanox));
  return stanox;
}

const stations = loadJson<StationTable>('../data/stations.json', 'Run `npm run data:stations` first.');

let feed: Feed;
let locations: LocationIndex;
let operatorName: OperatorNameFn = () => undefined;
let creds: Credentials | null = null;
let nrodOptions: NrodOptions | null = null;

if (feedKind === 'demo') {
  locations = LocationIndex.byKey(stations);
  feed = new DemoFeed(stations);
  operatorName = (toc) => OPERATORS[toc];
} else if (feedKind === 'nrod') {
  if (!env.NROD_USERNAME || !env.NROD_PASSWORD) {
    console.error('FEED=nrod needs NROD_USERNAME and NROD_PASSWORD (see .env.example).');
    process.exit(1);
  }
  creds = { username: env.NROD_USERNAME, password: env.NROD_PASSWORD };
  nrodOptions = {
    ...creds,
    host: env.NROD_HOST,
    port: env.NROD_PORT ? Number(env.NROD_PORT) : undefined,
    tls: env.NROD_TLS === 'true',
  };
  // Junctions, yards and signals too, so freight trains can be drawn where they are.
  const timingPointsFile = new URL('../data/timing-points.json', import.meta.url);
  const timingPoints = existsSync(timingPointsFile) ? (JSON.parse(readFileSync(timingPointsFile, 'utf8')) as TimingPointTable) : undefined;
  // Eurostar's stations beyond the Channel Tunnel (scripts/build-continent.ts).
  const continentFile = new URL('../data/continent.json', import.meta.url);
  const abroad = existsSync(continentFile) ? (JSON.parse(readFileSync(continentFile, 'utf8')) as { stations: StationTable }).stations : {};
  locations = LocationIndex.byStanox({ ...stations, ...abroad }, await loadStanox(creds), timingPoints);
  operatorName = liveOperatorName;
  feed = new NrodFeed({ ...nrodOptions, topic: env.NROD_TOPIC });
} else {
  console.error(`Unknown FEED "${feedKind}"; use demo or nrod.`);
  process.exit(1);
}

const trackFile = new URL('../data/track.json.gz', import.meta.url);
let track: TrackNetwork | null = null;
if (existsSync(trackFile)) {
  track = TrackNetwork.load(trackFile);
  const moved = locations.snapTo((lon, lat) => track!.snapPoint([lon, lat], 400));
  console.log(`Track network: ${track.edgeCount} edges; ${moved}/${locations.size} locations snapped onto track`);
} else {
  console.warn('No data/track.json.gz — trains will move in straight lines. Run `npm run data:track`.');
}

const paths = new PathService(locations, track);
const trackDistance = (from: string, to: string) => {
  const line = paths.between(from, to);
  return line ? lineLengthM(line) : null;
};
// TfL rail (Underground, DLR, Overground, Elizabeth line): live from TfL in
// both modes (TFL=off to disable).
const tflFile = new URL('../data/tfl.json', import.meta.url);
const tflOn = env.TFL !== 'off' && existsSync(tflFile);
// Overground, Elizabeth line and some Tube trains also report to TRUST; show
// each train once, from TfL.
// Live mode records how long trains take between reporting points (demo
// trains run to made-up times, so they would only spoil the record).
const runTimes = creds ? new RunTimes() : null;
// And where along each section the train describer's berth steps are (TD=off
// to leave the train describer feed alone), which then draw the trains that
// make them (BERTH_FIX=off to draw from TRUST alone, still learning them).
const berthPlaces = creds && env.TD !== 'off' ? new BerthPlaces() : null;
const store = new TrainStore(locations, operatorName, trackDistance, tflOn ? TFL_RUN_TOCS : new Set(), runTimes, berthPlaces);
store.setBerthFixes(env.BERTH_FIX !== 'off');
// The demo plans its own trains: where they stop and where they run through.
if (feed.plannedStops) store.setPlannedStops(feed.plannedStops.bind(feed));

const sources: TrainSource[] = [];
let tflRunTimes: RunTimes | null = null;
const tflRunTimesFile = join(stateDir, 'tfl-runtimes.json');
// (Saved with writeState, below; only ever called after start-up.)
const saveTflRunTimes = () => {
  if (tflRunTimes?.dirty) writeState(tflRunTimesFile, tflRunTimes.exportState(Date.now()));
};
// One path service per TfL line, each on that line's own track.
const tflPaths = new Map<string, PathService>();
const TFL_PATH_OPTIONS = { radiusM: 500, maxSnaps: 24, offTrackWeight: 5 };
if (tflOn) {
  const tflData = JSON.parse(readFileSync(tflFile, 'utf8')) as TflData;
  const tflLocations = LocationIndex.byKey(tflData.stations);
  const tflTrackFile = new URL('../data/tfl-track.json.gz', import.meta.url);
  const tracks = existsSync(tflTrackFile)
    ? (JSON.parse(gunzipSync(readFileSync(tflTrackFile)).toString('utf8')) as { lines: Record<string, TrackJson> }).lines
    : {};
  for (const lineId of Object.keys(tflData.lines)) {
    const track = tracks[lineId] ? new TrackNetwork(tracks[lineId]) : null;
    // Interchanges stack several tracks near one station, so try many; and a
    // line with tunnel and surface tracks side by side must keep to the one
    // at the station (Elizabeth line at Whitechapel).
    tflPaths.set(lineId, new PathService(tflLocations, track, TFL_PATH_OPTIONS));
  }
  const missing = Object.keys(tflData.lines).filter((id) => !tracks[id]);
  const loads = TflLoads.load(new URL('../data/tfl-loads.json.gz', import.meta.url));
  // Underground runs between stations, learned from TfL's location text and
  // kept across restarts (TFL_LOCATIONS=off draws from predictions alone).
  tflRunTimes = new RunTimes();
  if (existsSync(tflRunTimesFile)) {
    try {
      const n = tflRunTimes.importState(JSON.parse(readFileSync(tflRunTimesFile, 'utf8')) as RunTimesState);
      console.log(`Restored Underground run times for ${n} sections`);
    } catch (err) {
      console.warn(`Could not restore Underground run times: ${(err as Error).message}`);
    }
  }
  setInterval(() => {
    try { saveTflRunTimes(); } catch (err) { console.warn(`Could not save Underground run times: ${(err as Error).message}`); }
  }, SAVE_RUN_TIMES_EVERY_MS);
  sources.push(new TflTracker(tflData, tflLocations, (lineId) => tflPaths.get(lineId)!, {
    appKey: env.TFL_APP_KEY, loads, runTimes: tflRunTimes, useLocations: env.TFL_LOCATIONS !== 'off',
  }));
  console.log(`TfL: ${Object.keys(tflData.lines).length} lines${missing.length ? ` (straight lines for ${missing.join(', ')})` : ''}`);
}

// Live mode: each train's schedule (origin, destination, calling points,
// operator) from the daily timetable, and its trains kept across restarts.
let timetable: Timetable | null = null;
let plannedStops: ((id: string) => PlannedStop[] | undefined) | undefined = feed.plannedStops?.bind(feed);
const stateFile = join(stateDir, 'trains.json');
const runTimesFile = join(stateDir, 'runtimes.json');
const berthsFile = join(stateDir, 'berths.json');
const smartFile = join(stateDir, 'smart.json');
// Short-notice schedules (VSTP): applied to each day's timetable as it loads,
// and kept across restarts until they have run.
const vstpFile = join(stateDir, 'vstp.json');
let vstp: VstpSchedule[] = [];
let vstpChanged = false;
const writeState = (file: string, data: unknown) => {
  mkdirSync(stateDir, { recursive: true });
  writeFileSync(`${file}.part`, JSON.stringify(data));
  renameSync(`${file}.part`, file);
};
const saveRunTimes = () => {
  if (runTimes?.dirty) writeState(runTimesFile, runTimes.exportState(Date.now()));
};
const saveBerths = () => {
  if (berthPlaces?.dirty) writeState(berthsFile, berthPlaces.exportState(Date.now()));
};
/** SMART from the last download, then from Network Rail when that is a week old (or missing). */
let smartLoaded = false;
const loadSmart = async (c: Credentials) => {
  const age = existsSync(smartFile) ? Date.now() - statSync(smartFile).mtimeMs : Infinity;
  if (!smartLoaded && age < Infinity) {
    try {
      store.setSmart(new Smart(JSON.parse(readFileSync(smartFile, 'utf8')) as SmartRow[]));
      smartLoaded = true;
    } catch (err) {
      console.warn(`Could not read SMART: ${(err as Error).message}`);
    }
  }
  if (smartLoaded && age < SMART_MAX_AGE_MS) return;
  try {
    const rows = await fetchSmart(c);
    const smart = new Smart(rows);
    store.setSmart(smart);
    smartLoaded = true;
    console.log(`SMART: ${smart.size} berth steps to TRUST events`);
    writeState(smartFile, rows);
  } catch (err) {
    console.warn(`Could not download SMART: ${(err as Error).message}`);
  }
};
const saveState = () => {
  writeState(stateFile, store.exportState(Date.now()));
  if (vstpChanged) {
    writeState(vstpFile, vstp);
    vstpChanged = false;
  }
};
if (creds) {
  if (existsSync(stateFile)) {
    try {
      const restored = store.importState(JSON.parse(readFileSync(stateFile, 'utf8')) as StoreState, Date.now());
      console.log(`Restored ${restored} trains from the last run`);
    } catch (err) {
      console.warn(`Could not restore trains: ${(err as Error).message}`);
    }
  }
  setInterval(() => {
    try { saveState(); } catch (err) { console.warn(`Could not save trains: ${(err as Error).message}`); }
  }, SAVE_EVERY_MS);
  if (runTimes && existsSync(runTimesFile)) {
    try {
      const n = runTimes.importState(JSON.parse(readFileSync(runTimesFile, 'utf8')) as RunTimesState);
      console.log(`Restored run times for ${n} sections`);
    } catch (err) {
      console.warn(`Could not restore run times: ${(err as Error).message}`);
    }
  }
  if (berthPlaces && existsSync(berthsFile)) {
    try {
      const n = berthPlaces.importState(JSON.parse(readFileSync(berthsFile, 'utf8')) as BerthPlacesState);
      console.log(`Restored places for ${n} berth steps`);
    } catch (err) {
      console.warn(`Could not restore berth places: ${(err as Error).message}`);
    }
  }
  setInterval(() => {
    try { saveRunTimes(); } catch (err) { console.warn(`Could not save run times: ${(err as Error).message}`); }
  }, SAVE_RUN_TIMES_EVERY_MS);
  if (berthPlaces && nrodOptions) {
    setInterval(() => {
      try { saveBerths(); } catch (err) { console.warn(`Could not save berth places: ${(err as Error).message}`); }
    }, SAVE_BERTHS_EVERY_MS);
    const c = creds;
    void loadSmart(c);
    // Hourly: a failed download is tried again soon; otherwise it waits for the week.
    setInterval(() => void loadSmart(c), 60 * 60_000);
    const td = new TdFeed(nrodOptions);
    store.setBerthFeed(() => td.status());
    td.start((steps) => store.berthSteps(steps));
  }
  if (existsSync(vstpFile)) {
    try { vstp = JSON.parse(readFileSync(vstpFile, 'utf8')) as VstpSchedule[]; } catch { /* start afresh */ }
  }
  keepTimetable({
    creds,
    file: join(stateDir, 'schedule-full.json.gz'),
    name: (key) => locations.name(key),
    onLoad: (t) => {
      const kept = vstp.filter((v) => v.schedule_end_date >= t.dates[0]);
      vstpChanged ||= kept.length !== vstp.length;
      vstp = kept;
      const added = vstp.reduce((n, v) => n + t.addVstp(v), 0);
      if (added) console.log(`[vstp] ${added} short-notice schedules added to the timetable`);
      timetable = t;
      store.setTimetable(t);
    },
  });
  // Trains without a schedule pick one up at their next report.
  new VstpFeed(nrodOptions ?? creds).start((v) => {
    vstp.push(v);
    vstpChanged = true;
    timetable?.addVstp(v);
  });
  plannedStops = (id) => {
    const s = store.scheduleOf(id);
    return s && timetable?.plannedStops(s.uid, s.date);
  };
}

/** A rail train's timetabled stops, marking those it has passed: up to where it was last reported. */
function railSearchStops(view: TrainView): SearchStop[] {
  const stops = plannedStops?.(view.id) ?? [];
  // Where it was last reported; on a round trip the place comes up twice,
  // so the visit timetabled nearest the report.
  let at = -1;
  stops.forEach((s, i) => {
    if (s.key !== view.from.key) return;
    const gap = (t?: number) => Math.abs((t ?? Infinity) - view.reportedAt);
    if (at < 0 || gap(s.dep ?? s.arr) < gap(stops[at].dep ?? stops[at].arr)) at = i;
  });
  // Not placed in its timetable: leave it to search to judge by the clock.
  if (at < 0) return stops;
  return stops.map((s, i) => ({ ...s, passed: i < at || (i === at && view.state !== 'stopped'), here: i === at && view.state === 'stopped' }));
}

const app = createApp({
  feed,
  store,
  sources,
  publicDir: fileURLToPath(new URL('../public', import.meta.url)),
  describe: (id) => describeTrain(id, store, locations, paths, plannedStops),
  path: (from, to, line) => (line ? tflPaths.get(line) : paths)?.between(from, to) ?? null,
  search: (q, station) => {
    const all = [
      ...store.snapshot().map((view) => ({ view, stops: railSearchStops(view) })),
      ...sources.flatMap((s) => (s.searchStops ? s.snapshot().map((view) => ({ view, stops: s.searchStops!(view.id) })) : [])),
    ];
    const now = Date.now();
    // One station's board, or the stations the words name.
    return station ? { results: searchByStation(q, all, now, station) } : { results: [], stations: stationsNamed(q, all, now) };
  },
});

app.server.listen(port, () => {
  console.log(`every-train (${feedKind}) on http://localhost:${port} — ${locations.size} mapped locations`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (creds) {
      try { saveState(); } catch { /* best effort on the way out */ }
      try { saveRunTimes(); } catch { /* best effort on the way out */ }
      try { saveBerths(); } catch { /* best effort on the way out */ }
    }
    try { saveTflRunTimes(); } catch { /* best effort on the way out */ }
    app.close();
    process.exit(0);
  });
}
