import { describe, expect, it } from 'vitest';
import { BerthPlaces, berthKey } from '../src/engine/berthPlaces.ts';
import { LocationIndex } from '../src/engine/locations.ts';
import { shareAt, timeAtShare } from '../src/engine/runProfile.ts';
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

describe('TrainStore with berth steps', () => {
  const live = () => {
    const places = new BerthPlaces();
    const store = new TrainStore(index, undefined, () => 20_000, new Set(), null, places);
    store.setSmart(smart);
    return { store, places };
  };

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
    const { store, places } = live();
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
