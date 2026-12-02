import { describe, expect, it } from 'vitest';
import { LocationIndex } from '../src/engine/locations.ts';
import { PathService } from '../src/engine/paths.ts';
import { RunTimes } from '../src/engine/runTimes.ts';
import { platformNumber, type TflData, type TflOptions, type TflPrediction, TflTracker } from '../src/tfl/tflTracker.ts';

// Four-station lines, A-B-C-D, roughly 1 km apart (no track data, so
// straight-line distances).
const data: TflData = {
  lines: {
    central: { name: 'Central', mode: 'tube', color: '#E32017', routes: [['A', 'B', 'C', 'D']] },
    dlr: { name: 'DLR', mode: 'dlr', color: '#00A4A7', routes: [['A', 'B', 'C', 'D']] },
    windrush: { name: 'Windrush', mode: 'overground', color: '#EF4D5E', routes: [['A', 'B', 'C', 'D']] },
  },
  stations: {
    A: { name: 'Alpha', lat: 51.5, lon: -0.2 },
    B: { name: 'Bravo', lat: 51.5, lon: -0.186 },
    C: { name: 'Charlie', lat: 51.5, lon: -0.172 },
    D: { name: 'Delta', lat: 51.5, lon: -0.158 },
  },
};
const locations = LocationIndex.byKey(data.stations);
const NOW = Date.UTC(2026, 10, 1, 9, 0, 0);

function tracker(opts: TflOptions = {}) {
  const paths = new PathService(locations, null);
  return new TflTracker(data, locations, () => paths, opts);
}

function pred(naptanId: string, tts: number, extra: Partial<TflPrediction> = {}): TflPrediction {
  return { lineId: 'central', vehicleId: '261', naptanId, timeToStation: tts, destinationNaptanId: 'D', destinationName: 'Delta Underground Station', ...extra };
}

describe('TflTracker: trains with numbers', () => {
  it('places a train between its previous and next station', () => {
    const t = tracker();
    t.update([pred('C', 60), pred('D', 180)], NOW);
    const [v] = t.snapshot();
    expect(v).toMatchObject({ id: 'TFL-central-261', mode: 'tube', state: 'moving', color: '#E32017', destination: 'Delta', operator: 'Central line' });
    expect(v.from.name).toBe('Bravo');
    expect(v.to?.name).toBe('Charlie');
    const progress = (NOW - v.departedAt) / v.runMs;
    expect(progress).toBeGreaterThan(0);
    expect(progress).toBeLessThan(1);
  });

  it('takes running speed from TfL predictions for the next sections', () => {
    const t = tracker();
    // C to D (about 970 m) predicted at 120 s, less 30 s dwell and 20 s
    // start/stop: 70 s running, about 50 km/h.
    t.update([pred('C', 60), pred('D', 180)], NOW);
    const [v] = t.snapshot();
    expect(v.speedKmh).toBeGreaterThan(30);
    expect(v.speedKmh).toBeLessThan(45);
    // The section runs at that speed plus start/stop time.
    expect(v.runMs / 1000).toBeGreaterThan(80);
    expect(v.runMs / 1000).toBeLessThan(100);
  });

  it("times trains from when TfL made the prediction, so a cached copy re-times nothing", () => {
    // timeToStation counts from the prediction's timestamp, and TfL serves
    // arrivals through a cache: the same copy can come back on the next poll.
    const madeAgo = (ms: number) => {
      const timestamp = new Date(NOW - ms).toISOString();
      return [pred('C', 120, { timestamp }), pred('D', 280, { timestamp })];
    };
    const fresh = tracker();
    fresh.update(madeAgo(0), NOW);
    const now = fresh.snapshot()[0];

    // Made 45 s ago: the train is 45 s further on than one made now.
    const t = tracker();
    const cached = madeAgo(45_000);
    t.update(cached, NOW);
    const first = t.snapshot()[0];
    expect(now.state).toBe('moving');
    expect(first.state).toBe('moving');
    expect(first.runMs).toBe(now.runMs);
    expect(first.departedAt).toBeCloseTo(now.departedAt - 45_000, 2);
    expect(t.describe(first.id)!.stops[2].expectedArr).toBe(NOW + 75_000);
    expect(first.reportedAt).toBe(NOW - 45_000);

    // The same copy again 30 s later: the train is where it was timed to be.
    t.update(cached, NOW + 30_000);
    const second = t.snapshot()[0];
    expect(second.state).toBe('moving');
    expect(second.departedAt).toBe(first.departedAt);
    expect(second.runMs).toBe(first.runMs);
    expect(t.describe(second.id)!.stops[2].expectedArr).toBe(NOW + 75_000);
  });

  it('works out the direction from later predictions', () => {
    const t = tracker();
    t.update([pred('B', 60, { destinationNaptanId: 'A' }), pred('A', 180, { destinationNaptanId: 'A' })], NOW);
    const [v] = t.snapshot();
    expect(v.from.name).toBe('Charlie');
    expect(v.to?.name).toBe('Bravo');
  });

  it('shows a train about to arrive as standing at the station', () => {
    const t = tracker();
    t.update([pred('C', 10), pred('D', 130)], NOW);
    // `toward` says which way it faces.
    expect(t.snapshot()[0]).toMatchObject({ state: 'stopped', to: null, speedKmh: 0, toward: 'D' });
    expect(t.snapshot()[0].from.name).toBe('Charlie');
  });

  it('describes the whole route with predicted arrivals', () => {
    const t = tracker();
    t.update([pred('C', 60), pred('D', 180)], NOW);
    const d = t.describe('TFL-central-261')!;
    expect(d.stops.map((s) => [s.name, s.status])).toEqual([
      ['Alpha', 'passed'],
      ['Bravo', 'passed'],
      ['Charlie', 'upcoming'],
      ['Delta', 'upcoming'],
    ]);
    expect(d.stops[2].expectedArr).toBe(NOW + 60_000);
    expect(d.previous?.name).toBe('Bravo');
    expect(d.next?.name).toBe('Charlie');
    expect(d.pathBehind.length).toBeGreaterThan(1);
    expect(d.pathAhead.length).toBeGreaterThan(1);
    // The line's trains.
    expect(d.service).toMatchObject({ stock: '1992 Stock', kind: 'tube' });
  });

  it("puts TfL's platform on the station its prediction is for", () => {
    const t = tracker();
    t.update([pred('C', 60, { platformName: 'Eastbound - Platform 2' }), pred('D', 180)], NOW);
    expect(t.describe('TFL-central-261')!.stops.map((s) => s.platform)).toEqual([undefined, undefined, '2', undefined]);
    expect(t.searchStops('TFL-central-261').map((s) => s.platform)).toEqual([undefined, undefined, '2', undefined]);
    expect(platformNumber('Westbound - Platform 10a')).toBe('10A');
    expect(platformNumber('Platform Unknown')).toBeUndefined();
    expect(platformNumber(undefined)).toBeUndefined();
  });

  it('treats "Check Front of Train" as an unknown destination', () => {
    const t = tracker();
    t.update([pred('C', 60, { destinationNaptanId: undefined, destinationName: undefined, towards: 'Check Front of Train' }), pred('D', 180, { destinationNaptanId: undefined, destinationName: undefined })], NOW);
    expect(t.snapshot()[0].destination).toBeUndefined();
  });

  it('ignores Underground predictions without a usable train number', () => {
    const t = tracker();
    t.update([pred('C', 60, { vehicleId: '000' }), pred('C', 60, { vehicleId: '' })], NOW);
    expect(t.snapshot()).toHaveLength(0);
  });

  // Overground and Elizabeth line ids are trips; TfL lists later ones too.
  it('ignores trips that have not started yet', () => {
    const t = tracker();
    t.update([pred('C', 3600), pred('D', 3720)], NOW);
    expect(t.snapshot()).toHaveLength(0);
  });

  it('ignores a stray "due now" at the first station of a later trip', () => {
    const t = tracker();
    t.update([pred('A', 10), pred('B', 2000), pred('C', 2120)], NOW);
    expect(t.snapshot()).toHaveLength(0);
  });

  it('drops a train only after it is missing from two polls', () => {
    const t = tracker();
    t.update([pred('C', 60)], NOW);
    t.drainChanges();
    t.update([], NOW + 30_000);
    expect(t.snapshot()).toHaveLength(1);
    t.update([], NOW + 60_000);
    expect(t.snapshot()).toHaveLength(0);
    expect(t.drainChanges().removals).toEqual(['TFL-central-261']);
  });
});

describe("TflTracker: the Underground's location text", () => {
  // Predictions made at `ms` past NOW, all carrying the same location text.
  const at = (ms: number, text: string, preds: [string, number][], vehicleId = '261') =>
    preds.map(([station, tts]) => pred(station, tts, { vehicleId, timestamp: new Date(NOW + ms).toISOString(), currentLocation: text }));

  it('keeps a train at the station the text says it is standing at', () => {
    const t = tracker();
    // Charlie is still predicted a minute away, but the train is there.
    t.update(at(0, 'At Charlie Platform 1', [['C', 60], ['D', 180]]), NOW);
    expect(t.snapshot()[0]).toMatchObject({ state: 'stopped', toward: 'D' });
    expect(t.snapshot()[0].from.name).toBe('Charlie');
    expect(t.locationStats(NOW)).toMatchObject({ on: true, atStation: 1 });
  });

  it('keeps running a train to a station TfL stopped predicting before it got there', () => {
    const t = tracker();
    t.update(at(0, 'Between Bravo and Charlie', [['C', 40], ['D', 160]]), NOW);
    // Charlie has gone from its predictions, but the train is still approaching it.
    t.update(at(35_000, 'Approaching Charlie', [['D', 125]]), NOW + 35_000);
    const [v] = t.snapshot();
    expect(v.state).toBe('moving');
    expect([v.from.name, v.to?.name]).toEqual(['Bravo', 'Charlie']);
    expect(v.departedAt + v.runMs).toBe(NOW + 40_000);
    expect(t.describe(v.id)!.next?.name).toBe('Charlie');
  });

  it('draws a train from when the text showed it leaving', () => {
    const t = tracker();
    t.update(at(0, 'At Bravo Platform 1', [['C', 100], ['D', 220]]), NOW);
    t.update(at(40_000, 'Left Bravo', [['C', 70], ['D', 190]]), NOW + 40_000);
    const [v] = t.snapshot();
    // It left between the two predictions.
    expect(v).toMatchObject({ state: 'moving', departedAt: NOW + 20_000, runMs: 90_000 });
    expect(t.locationStats(NOW).fromDeparture).toBe(1);
  });

  // Five trains run Bravo to Charlie in 60 s: left between 0 and 30 s, there between 60 and 90 s.
  const fiveRuns = (t: TflTracker) => {
    const all = (ms: number, text: string, preds: [string, number][]) => ['1', '2', '3', '4', '5'].flatMap((v) => at(ms, text, preds, v));
    t.update(all(0, 'At Bravo Platform 1', [['C', 120], ['D', 240]]), NOW);
    t.update(all(30_000, 'Left Bravo', [['C', 90], ['D', 210]]), NOW + 30_000);
    t.update(all(60_000, 'Between Bravo and Charlie', [['C', 30], ['D', 150]]), NOW + 60_000);
    t.update(all(90_000, 'At Charlie', [['C', 5], ['D', 120]]), NOW + 90_000);
  };

  it('learns how long runs between stations take, and times the section by them', () => {
    const runTimes = new RunTimes();
    const t = tracker({ runTimes });
    fiveRuns(t);
    const leg = { from: 'B', to: 'C', profile: 'tfl:central', startsStopped: true, endsStopped: true };
    expect(runTimes.estimate(leg)?.ms).toBe(60_000);
    // A train with nothing seen of its departure runs the section in the usual time.
    t.update(at(120_000, 'Between Bravo and Charlie', [['C', 50], ['D', 170]], '77'), NOW + 120_000);
    expect(t.snapshot().find((v) => v.id === 'TFL-central-77')).toMatchObject({ runMs: 60_000, departedAt: NOW + 110_000 });
  });

  it('scores where trains were drawn against where the text later showed them', () => {
    const t = tracker({ runTimes: new RunTimes() });
    fiveRuns(t);
    const { positions } = t.locationStats(NOW + 90_000);
    expect(positions.depart?.seen).toBe(5);
    expect(positions.arrive?.seen).toBe(5);
    expect(positions.midRun?.seen).toBe(15);
    // Drawn standing at Bravo when it left; a little short of Charlie when it got there.
    expect(positions.depart!.kmOff.p50).toBe(0);
    expect(positions.arrive!.kmOff.p50).toBeGreaterThan(0);
    expect(positions.arrive!.kmOff.p50).toBeLessThan(0.2);
  });

  it('times a section by its usual run with no text at all', () => {
    const t = tracker({ runTimes: new RunTimes() });
    fiveRuns(t);
    t.update([pred('C', 50, { vehicleId: '88', timestamp: new Date(NOW + 120_000).toISOString() }), pred('D', 170, { vehicleId: '88', timestamp: new Date(NOW + 120_000).toISOString() })], NOW + 120_000);
    expect(t.snapshot().find((v) => v.id === 'TFL-central-88')).toMatchObject({ state: 'moving', runMs: 60_000, departedAt: NOW + 110_000 });
  });

  it("seen leaving, a train is due between TfL's time and the usual run from then", () => {
    const t = tracker({ runTimes: new RunTimes() });
    fiveRuns(t);
    t.update(at(120_000, 'At Bravo Platform 1', [['C', 100], ['D', 220]], '99'), NOW + 120_000);
    t.update(at(150_000, 'Left Bravo', [['C', 80], ['D', 200]], '99'), NOW + 150_000);
    // Left at 135 s; TfL says Charlie at 230 s, the usual run 195 s.
    expect(t.snapshot().find((v) => v.id === 'TFL-central-99')).toMatchObject({ state: 'moving', departedAt: NOW + 135_000, runMs: 77_500 });
  });

  it('keeps a train where the newer predictions put it when TfL serves an older copy', () => {
    const t = tracker();
    t.update(at(60_000, 'At Charlie Platform 1', [['C', 60], ['D', 180]]), NOW + 60_000);
    t.update(at(30_000, 'Between Bravo and Charlie', [['C', 90], ['D', 210]]), NOW + 90_000);
    expect(t.snapshot()[0].state).toBe('stopped');
    expect(t.snapshot()[0].from.name).toBe('Charlie');
  });

  it('does not time a departure from text more than a minute apart', () => {
    const t = tracker();
    t.update(at(0, 'At Bravo Platform 1', [['C', 160], ['D', 280]]), NOW);
    t.update(at(90_000, 'Left Bravo', [['C', 70], ['D', 190]]), NOW + 90_000);
    const stats = t.locationStats(NOW + 90_000);
    expect(stats.positions.depart).toBeUndefined();
    expect(stats.fromDeparture).toBe(0);
  });

  it('reads no location text for other networks', () => {
    const t = tracker();
    t.update(at(0, 'At Charlie Platform 1', [['C', 60], ['D', 180]]).map((p) => ({ ...p, lineId: 'windrush' })), NOW);
    expect(t.snapshot()[0].state).toBe('moving');
    expect(t.locationStats(NOW).atStation).toBe(0);
  });

  it('draws from predictions alone when told to, still learning', () => {
    const runTimes = new RunTimes();
    const t = tracker({ runTimes, useLocations: false });
    t.update(at(0, 'At Charlie Platform 1', [['C', 60], ['D', 180]]), NOW);
    expect(t.snapshot()[0].state).toBe('moving');
    fiveRuns(t);
    expect(runTimes.stats).toEqual({ sections: 1, runs: 5, timed: 1 });
    expect(t.locationStats(NOW)).toMatchObject({ on: false, atStation: 0, fromDeparture: 0 });
    // Nor timed by the learned run.
    t.update([pred('C', 50, { vehicleId: '88', timestamp: new Date(NOW + 120_000).toISOString() }), pred('D', 170, { vehicleId: '88', timestamp: new Date(NOW + 120_000).toISOString() })], NOW + 120_000);
    expect(t.snapshot().find((v) => v.id === 'TFL-central-88')!.runMs).not.toBe(60_000);
  });
});

describe('TflTracker: line status', () => {
  it('reports disrupted lines with their worst status, and whether the whole line is closed', () => {
    const t = tracker();
    t.setLineStatus([
      { id: 'central', lineStatuses: [{ statusSeverity: 9, statusSeverityDescription: 'Minor Delays' }, { statusSeverity: 4, statusSeverityDescription: 'Planned Closure', reason: ' No service today. ' }] },
      { id: 'dlr', lineStatuses: [{ statusSeverity: 10, statusSeverityDescription: 'Good Service' }] },
      { id: 'not-a-line', lineStatuses: [{ statusSeverity: 2, statusSeverityDescription: 'Suspended' }] },
    ]);
    expect(t.status().lines).toEqual({ central: { summary: 'Planned Closure', reason: 'No service today.', closed: true } });
  });
});

describe('TflTracker: DLR trains inferred from station predictions', () => {
  const dlr = (naptanId: string, tts: number): TflPrediction => ({
    lineId: 'dlr', vehicleId: '', naptanId, timeToStation: tts, destinationNaptanId: 'D', destinationName: 'Delta DLR Station',
  });

  it('finds a train on each section whose next station expects it soon', () => {
    const t = tracker();
    // One train approaching C (then D), another far away (A in 10 min).
    t.update([dlr('C', 40), dlr('D', 150), dlr('A', 600)], NOW);
    const trains = t.snapshot();
    expect(trains).toHaveLength(1);
    expect(trains[0]).toMatchObject({ mode: 'dlr', operator: 'DLR', state: 'moving', headcode: '' });
    expect(trains[0].from.name).toBe('Bravo');
    expect(trains[0].to?.name).toBe('Charlie');
    const d = t.describe(trains[0].id)!;
    expect(d.stops.find((s) => s.name === 'Delta')?.expectedArr).toBe(NOW + 150_000);
  });

  it('keeps the same id as the train moves on to the next section', () => {
    const t = tracker();
    t.update([dlr('C', 40), dlr('D', 150)], NOW);
    const before = t.snapshot()[0].id;
    // 70 s later it has left C and is approaching D.
    t.update([dlr('D', 60)], NOW + 70_000);
    const after = t.snapshot();
    expect(after).toHaveLength(1);
    expect(after[0].id).toBe(before);
    expect(after[0].to?.name).toBe('Delta');
  });
});
