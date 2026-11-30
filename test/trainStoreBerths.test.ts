import { describe, expect, it } from 'vitest';
import { BerthPlaces, berthKey } from '../src/engine/berthPlaces.ts';
import { LocationIndex } from '../src/engine/locations.ts';
import { drawnShareAt, shareAt, timeAtShare } from '../src/engine/runProfile.ts';
import { type BerthStep, Smart } from '../src/engine/smart.ts';
import { TrainStore } from '../src/engine/trainStore.ts';
import type { TrustMessage } from '../src/trust/types.ts';

const index = LocationIndex.byStanox(
  {
    KNGX: { name: 'London Kings Cross', lat: 51.53, lon: -0.12 },
    STEVNGE: { name: 'Stevenage', lat: 51.9, lon: -0.21 },
    HITCHIN: { name: 'Hitchin', lat: 51.95, lon: -0.26 },
    PBRO: { name: 'Peterborough', lat: 52.57, lon: -0.25 },
    EDINBUR: { name: 'Edinburgh', lat: 55.95, lon: -3.19 },
    HAYMRKT: { name: 'Haymarket', lat: 55.95, lon: -3.22 },
  },
  {
    '87701': { tiplocs: ['KNGX'] },
    '86021': { tiplocs: ['STEVNGE'] },
    '86031': { tiplocs: ['HITCHIN'] },
    '70011': { tiplocs: ['PBRO'] },
    '09001': { tiplocs: ['EDINBUR'] },
    '09002': { tiplocs: ['HAYMRKT'] },
    // And a junction with no coordinates.
    '86099': { tiplocs: ['WYMONDJ'], name: 'Wymondley Junction' },
  },
);
const T0 = Date.UTC(2026, 10, 28, 12, 0, 0);
const S = 1000;
const MIN = 60_000;
// Leaving Kings Cross is the step out of berth 0001; getting to Stevenage, 10 s after the step into 0103.
// Area Z8 is the next one along, by Hitchin; Z9 is Edinburgh's.
const smart = new Smart([
  ['Q1', 'B', '0001', '0003', '87701', 'B', 0],
  ['Q2', 'B', '0101', '0103', '86021', 'A', 10],
  ['Z8', 'B', '2001', '2003', '86031', 'B', 0],
  ['Z9', 'B', '1236', '1238', '09001', 'B', 0],
]);
const leg = { from: '87701', to: '86021', startsStopped: true, endsStopped: true };
const motion = { ...leg, accel: 0.5, brake: 0.6 };
const step = (descr: string, time: number, area: string, from: string, to: string): BerthStep => ({ time, area, from, to, descr });
const onTheWay = { area: 'Q2', from: '0099', to: '0101' };

function movement(hc: string, body: Record<string, string>): TrustMessage {
  return {
    header: { msg_type: '0003' },
    body: {
      train_id: `87${hc}MO31`,
      toc_id: '61',
      event_type: 'DEPARTURE',
      planned_event_type: 'DEPARTURE',
      loc_stanox: '87701',
      next_report_stanox: '86021',
      next_report_run_time: '20',
      timetable_variation: '0',
      variation_status: 'ON TIME',
      train_terminated: 'false',
      ...body,
    },
  };
}

/**
 * Kings Cross to Stevenage, TRUST and TD as they come: the departure step 20 s
 * into the minute TRUST reports (just before that report), two steps on the
 * way, and the step into Stevenage 5 s into the 16th minute.
 */
function run(store: TrainStore, hc: string, t: number, { leaves = true, extra = [] as BerthStep[], between = () => {} } = {}) {
  if (leaves) store.berthSteps([step(hc, t + 20 * S, 'Q1', '0001', '0003')]);
  store.apply(movement(hc, { actual_timestamp: String(t) }), t + 25 * S);
  store.berthSteps([step(hc, t + 260 * S, 'Q1', '0003', '0005'), step(hc, t + 500 * S, onTheWay.area, onTheWay.from, onTheWay.to), ...extra]);
  between();
  store.berthSteps([step(hc, t + 16 * MIN + 5 * S, 'Q2', '0101', '0103')]);
  store.apply(movement(hc, { event_type: 'ARRIVAL', planned_event_type: 'ARRIVAL', loc_stanox: '86021', actual_timestamp: String(t + 16 * MIN), next_report_stanox: '70011' }), t + 16 * MIN + 20 * S);
}

const live = ({ fixes = true } = {}) => {
  const places = new BerthPlaces();
  const store = new TrainStore(index, undefined, () => 20_000, new Set(), null, places);
  store.setSmart(smart);
  store.setBerthFixes(fixes);
  return { store, places };
};

describe('TrainStore with berth steps', () => {
  it('learns where each step is along the section from the trains that made it', () => {
    const { store, places } = live();
    run(store, '1S12', T0);
    run(store, '1S14', T0 + 20 * MIN);
    run(store, '1S16', T0 + 40 * MIN);
    const b = store.stats.berths!;
    expect(b.steps).toEqual({ received: 12, kept: 12, sharedHeadcode: 0, farAway: 0 });
    expect(b.runs).toEqual({ ended: 3, exactStart: 3, exactEnd: 3, learned: 3, untrustedSteps: 0 });
    expect(b.smartRows).toBe(4);
    // The two on the way and the one into Stevenage; not the step it left by.
    expect(b.places).toEqual({ steps: 3, placed: 3, places: 9 });
    // Left 20 s in, there 16:15 in: 240 s into a 955 s run from a stand to a stand.
    expect(places.place(berthKey(leg, { area: 'Q1', from: '0003', to: '0005' }))).toBeCloseTo(shareAt(20_000, 955 * S, motion, 240 * S), 3);
    expect(places.place(berthKey(leg, { area: 'Q2', from: '0101', to: '0103' }))).toBeGreaterThan(0.99);
    // Nothing placed before the third run ended, so nothing to fix on yet.
    expect(b.predictions).toMatchObject({ runs: 3 });
    expect(b.predictions).not.toHaveProperty('compared');
  });

  it('then scores how close the train would have been, put back on its last placed step but the one it got there by', () => {
    const { store, places } = live({ fixes: false });
    for (const [i, hc] of ['1S12', '1S14', '1S16'].entries()) run(store, hc, T0 + i * 20 * MIN);
    const share = places.place(berthKey(leg, onTheWay))!;
    const t = T0 + 60 * MIN;
    run(store, '1S18', t);
    const p = store.stats.berths!.predictions;
    expect(p.compared?.runs).toBe(1);
    // Drawn to take the timetable's 20 minutes from 30 s in: there 4:15 early.
    expect(p.compared?.shown?.minutesOff.p50).toBe(4.25);
    // Put back on the step 500 s in, then at the drawn pace: still early, by less.
    const fixedMs = t + 16 * MIN + 15 * S - (t + 500 * S + 20 * MIN - timeAtShare(20_000, 20 * MIN, motion, share));
    expect(fixedMs).toBeLessThan(0);
    expect(p.compared?.fixed?.minutesOff.p50).toBeCloseTo(-fixedMs / MIN, 2);
    expect(p.compared!.fixed!.minutesOff.p50).toBeLessThan(p.compared!.shown!.minutesOff.p50);
  });

  it('drawing from the steps, scores the train as drawn up to the step that times getting there', () => {
    const { store } = live();
    for (const [i, hc] of ['1S12', '1S14', '1S16', '1S18'].entries()) run(store, hc, T0 + i * 20 * MIN);
    const p = store.stats.berths!.predictions;
    expect(p.compared?.runs).toBe(1);
    // Put back on the step 500 s in, as the shadow score has it; the step into
    // Stevenage puts it back too, but would score itself.
    expect(p.compared!.shown!.minutesOff.p50).toBe(p.compared!.fixed!.minutesOff.p50);
    expect(p.compared!.shown!.minutesOff.p50).toBeLessThan(4.25);
    expect(p.compared!.shown!.minutesOff.p50).toBeGreaterThan(1);
  });

  it('scores but does not learn a run without the describer’s time for leaving', () => {
    const { store } = live();
    run(store, '1S12', T0, { leaves: false });
    const b = store.stats.berths!;
    expect(b.runs).toEqual({ ended: 1, exactStart: 0, exactEnd: 1, learned: 0, untrustedSteps: 0 });
    expect(b.places.steps).toBe(0);
    expect(b.predictions.runs).toBe(1);
  });

  it('learns steps in a TD area near the section, not in one far away', () => {
    const { store, places } = live();
    const near = { area: 'Z8', from: '2001', to: '2003' };
    for (const [i, hc] of ['1S12', '1S14', '1S16'].entries()) {
      const t = T0 + i * 20 * MIN;
      run(store, hc, t, { extra: [step(hc, t + 300 * S, near.area, near.from, near.to), step(hc, t + 310 * S, 'Z9', '1236', '1238')] });
    }
    const b = store.stats.berths!;
    // Another train with the same headcode each time, in Edinburgh.
    expect(b.steps.farAway).toBe(3);
    expect(places.place(berthKey(leg, near))).toBeDefined();
    expect(b.runs.untrustedSteps).toBe(0);
  });

  it('does not learn a far step it picked up before its first report', () => {
    const { store } = live();
    // Just after the step it leaves by, and before its first report: kept with it, as nothing says otherwise yet.
    store.berthSteps([step('1S12', T0 + 20 * S, 'Q1', '0001', '0003'), step('1S12', T0 + 24 * S, 'Z9', '1236', '1238')]);
    run(store, '1S12', T0, { leaves: false });
    expect(store.stats.berths!.runs).toMatchObject({ learned: 1, untrustedSteps: 1 });
  });

  it('gives a step to the train with that headcode near it', () => {
    const { store } = live();
    store.apply(movement('1S12', { actual_timestamp: String(T0) }), T0);
    store.apply({ ...movement('1S12', {}), body: { ...movement('1S12', {}).body, train_id: '091S12MO31', loc_stanox: '09001', next_report_stanox: '09002', next_report_run_time: '3', actual_timestamp: String(T0) } }, T0);
    store.berthSteps([step('1S12', T0 + 30 * S, 'Q1', '0003', '0005'), step('1S12', T0 + 40 * S, 'Z9', '1236', '1238')]);
    expect(store.stats.berths!.steps).toEqual({ received: 2, kept: 2, sharedHeadcode: 0, farAway: 0 });
  });

  it('does not place a stopping run first heard of leaving where it stopped', () => {
    const { store } = live();
    store.berthSteps([step('1S12', T0 + 20 * S, 'Q1', '0001', '0003')]);
    store.apply(movement('1S12', { actual_timestamp: String(T0) }), T0 + 25 * S);
    store.berthSteps([step('1S12', T0 + 16 * MIN + 5 * S, 'Q2', '0101', '0103')]);
    store.apply(movement('1S12', { loc_stanox: '86021', actual_timestamp: String(T0 + 18 * MIN), next_report_stanox: '70011' }), T0 + 18 * MIN + 5 * S);
    expect(store.stats.berths!.runs.ended).toBe(0);
  });

  it('keeps the step it left by through a report on the way', () => {
    const { store } = live();
    // Heard of at a junction it can't be placed at, 13 minutes after leaving, with no next point.
    run(store, '1S12', T0, {
      between: () => store.apply(movement('1S12', { event_type: 'ARRIVAL', planned_event_type: 'ARRIVAL', loc_stanox: '86099', actual_timestamp: String(T0 + 13 * MIN), next_report_stanox: '', next_report_run_time: '' }), T0 + 13 * MIN + 5 * S),
    });
    expect(store.stats.berths!.runs).toMatchObject({ ended: 1, exactStart: 1, learned: 1 });
  });

  it('drops steps for a headcode two trains on the map share', () => {
    const { store } = live();
    store.apply(movement('1S12', { actual_timestamp: String(T0) }), T0);
    store.apply({ ...movement('1S12', {}), body: { ...movement('1S12', {}).body, train_id: '891S12MO31', actual_timestamp: String(T0) } }, T0);
    store.berthSteps([step('1S12', T0 + 30 * S, 'Q1', '0003', '0005')]);
    expect(store.stats.berths!.steps).toEqual({ received: 1, kept: 0, sharedHeadcode: 1, farAway: 0 });
  });

  it('keeps a step from just before a train’s first report, but not from long before', () => {
    const { store } = live();
    store.berthSteps([step('1S12', T0 - 10 * MIN, 'Q1', '0007', '0009')]);
    // run() sends the step it leaves by just before its first report.
    run(store, '1S12', T0);
    const b = store.stats.berths!;
    expect(b.steps).toMatchObject({ received: 5, kept: 4 });
    expect(b.runs).toMatchObject({ exactStart: 1, learned: 1 });
  });

  it('stops keeping a train’s steps once it has terminated', () => {
    const { store } = live();
    store.apply(movement('1S12', { actual_timestamp: String(T0) }), T0);
    store.apply(movement('1S12', { event_type: 'ARRIVAL', planned_event_type: 'DESTINATION', loc_stanox: '86021', actual_timestamp: String(T0 + 16 * MIN), train_terminated: 'true' }), T0 + 16 * MIN);
    store.berthSteps([step('1S12', T0 + 17 * MIN, 'Q2', '0103', '0105')]);
    expect(store.stats.berths!.steps.kept).toBe(0);
  });

  it('has no berth steps without somewhere to learn them', () => {
    const store = new TrainStore(index);
    store.apply(movement('1S12', { actual_timestamp: String(T0) }), T0);
    store.berthSteps([step('1S12', T0 + 30 * S, 'Q1', '0003', '0005')]);
    expect(store.stats).not.toHaveProperty('berths');
  });
});

describe('TrainStore drawing trains from berth steps', () => {
  const T = T0 + 3 * 60 * MIN;
  // As if three trains had made it, `share` of the way to Stevenage.
  const seed = (places: BerthPlaces, at: { area: string; from: string; to: string }, share: number) => {
    for (let i = 0; i < 3; i++) places.add(berthKey(leg, at), share, T0);
  };
  const view = (store: TrainStore) => store.snapshot()[0];
  const leave = (store: TrainStore, { stepFirst = true } = {}) => {
    const out = step('1S12', T + 20 * S, 'Q1', '0001', '0003');
    if (stepFirst) store.berthSteps([out]);
    store.apply(movement('1S12', { actual_timestamp: String(T) }), T + 25 * S);
    if (!stepFirst) store.berthSteps([out]);
    store.drainChanges();
  };

  it('draws a train leaving at the describer’s time for its report', () => {
    const { store } = live();
    leave(store);
    expect(view(store)).toMatchObject({ departedAt: T + 20 * S, runMs: 20 * MIN });
    expect(store.stats.berths!.fixes).toMatchObject({ on: true, exactStarts: 1, lateStarts: 0 });
  });

  it('and from the step it left by when that comes after TRUST’s report', () => {
    const { store } = live();
    store.apply(movement('1S12', { actual_timestamp: String(T) }), T + 5 * S);
    expect(view(store).departedAt).toBe(T + 30 * S);
    store.drainChanges();
    store.berthSteps([step('1S12', T + 20 * S, 'Q1', '0001', '0003')]);
    expect(view(store).departedAt).toBe(T + 20 * S);
    expect(store.drainChanges().upserts.map((v) => v.id)).toEqual(['871S12MO31']);
    expect(store.stats.berths!.fixes).toMatchObject({ exactStarts: 0, lateStarts: 1 });
  });

  it('puts a train held on the way back where its step is, then on at the same pace', () => {
    const { store, places } = live();
    seed(places, onTheWay, 0.5);
    leave(store);
    // Halfway, 15 minutes into a run drawn to take 20.
    const at = T + 15 * MIN;
    store.berthSteps([step('1S12', at, onTheWay.area, onTheWay.from, onTheWay.to)]);
    const v = view(store);
    expect(v.runMs).toBe(20 * MIN);
    expect(shareAt(20_000, 20 * MIN, motion, at - v.departedAt)).toBeCloseTo(0.5, 4);
    // And on from there in the time the rest of the run was drawn to take.
    expect(v.departedAt + v.runMs - at).toBeCloseTo(20 * MIN - timeAtShare(20_000, 20 * MIN, motion, 0.5), -1);
    expect(store.drainChanges().upserts).toHaveLength(1);
    const b = store.stats.berths!;
    expect(b.fixes).toMatchObject({ steps: 1, tooFast: 0, moved: 1 });
    // How far ahead it was drawn there; TRUST alone would have had it leave 10 s later.
    const off = (left: number) => Math.abs(drawnShareAt(20_000, 20 * MIN, motion, at - left) - 0.5) * 20;
    expect(b.atSteps.steps).toBe(1);
    expect(b.atSteps.drawn!.kmOff.p50).toBeCloseTo(off(T + 20 * S), 2);
    expect(b.atSteps.unfixed!.kmOff.p50).toBeCloseTo(off(T + 30 * S), 2);
    // Nearly 5 km ahead of where it was, on a 20 km section.
    expect(b.atSteps.drawn!.longKmOff!.p50).toBeGreaterThan(4.5);
  });

  it('puts a train back on a step it made before TRUST’s report of its leaving came', () => {
    const { store, places } = live();
    seed(places, onTheWay, 0.5);
    store.berthSteps([step('1S12', T + 20 * S, 'Q1', '0001', '0003')]);
    store.apply(movement('1S12', { actual_timestamp: String(T) }), T + 25 * S);
    store.apply(movement('1S12', { event_type: 'ARRIVAL', planned_event_type: 'ARRIVAL', loc_stanox: '86021', actual_timestamp: String(T + 20 * MIN), next_report_stanox: '70011' }), T + 20 * MIN);
    // From Stevenage on to Hitchin: TRUST's report of it leaving comes after its first step on the way.
    const leg2 = { from: '86021', to: '86031', startsStopped: true, endsStopped: true };
    for (let i = 0; i < 3; i++) places.add(berthKey(leg2, { area: 'Z8', from: '2001', to: '2003' }), 0.1, T0);
    const at = T + 22 * MIN;
    store.berthSteps([step('1S12', at + 90 * S, 'Z8', '2001', '2003')]);
    store.apply(movement('1S12', { loc_stanox: '86021', next_report_stanox: '86031', next_report_run_time: '5', actual_timestamp: String(at) }), at + 100 * S);
    const v = view(store);
    expect(v.to?.key).toBe('86031');
    expect(shareAt(20_000, v.runMs, v.motion!, at + 90 * S - v.departedAt)).toBeCloseTo(0.1, 4);
    expect(store.stats.berths!.fixes).toMatchObject({ steps: 1, moved: 1 });
  });

  it('leaves a train where it is drawn when the step is within MIN_FIX_M of it', () => {
    const { store, places } = live();
    const at = T + 500 * S;
    // 40 m further on than it is drawn: a second or two.
    seed(places, onTheWay, shareAt(20_000, 20 * MIN, motion, at - (T + 20 * S)) + 0.002);
    leave(store);
    store.berthSteps([step('1S12', at, onTheWay.area, onTheWay.from, onTheWay.to)]);
    expect(view(store).departedAt).toBe(T + 20 * S);
    expect(store.drainChanges().upserts).toHaveLength(0);
    expect(store.stats.berths!.fixes).toMatchObject({ steps: 1, moved: 0 });
  });

  it('puts back a train slow to get in, though only by metres, as it moves its arrival', () => {
    const { store, places } = live();
    // 40 m short of Stevenage, a minute after the run was drawn to end.
    seed(places, onTheWay, 0.998);
    leave(store);
    const at = T + 20 * S + 21 * MIN;
    store.berthSteps([step('1S12', at, onTheWay.area, onTheWay.from, onTheWay.to)]);
    const v = view(store);
    expect(v.departedAt + v.runMs).toBeCloseTo(at + 20 * MIN - timeAtShare(20_000, 20 * MIN, motion, 0.998), -2);
    expect(store.stats.berths!.fixes).toMatchObject({ steps: 1, moved: 1 });
    expect(store.stats.berths!.atSteps.drawn!.kmOff.p50).toBeLessThan(0.15);
  });

  it('does not put a train further on than it could have got since it left', () => {
    const { store, places } = live();
    seed(places, onTheWay, 0.9);
    leave(store);
    // 18 km in a minute.
    store.berthSteps([step('1S12', T + 80 * S, onTheWay.area, onTheWay.from, onTheWay.to)]);
    expect(view(store).departedAt).toBe(T + 20 * S);
    expect(store.stats.berths!.fixes).toMatchObject({ steps: 1, tooFast: 1, moved: 0 });
    expect(store.stats.berths!.atSteps.steps).toBe(0);
  });

  it('with BERTH_FIX off, draws from TRUST alone but still scores the steps', () => {
    const { store, places } = live({ fixes: false });
    seed(places, onTheWay, 0.5);
    leave(store);
    expect(view(store).departedAt).toBe(T + 30 * S);
    store.berthSteps([step('1S12', T + 15 * MIN, onTheWay.area, onTheWay.from, onTheWay.to)]);
    expect(view(store).departedAt).toBe(T + 30 * S);
    const b = store.stats.berths!;
    expect(b.fixes).toMatchObject({ on: false, exactStarts: 0, steps: 1, moved: 0 });
    expect(b.atSteps.drawn).toEqual(b.atSteps.unfixed);
  });
});
