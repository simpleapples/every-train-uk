import { describe, expect, it } from 'vitest';
import { BerthPlaces, type BerthPlacesState, berthKey } from '../src/engine/berthPlaces.ts';
import { drawnShareAt, shareAt, timeAtShare } from '../src/engine/runProfile.ts';

const T0 = Date.UTC(2026, 10, 28, 12, 0, 0);
const leg = { from: '87701', to: '86021', startsStopped: true, endsStopped: false };
const key = berthKey(leg, { area: 'Q1', from: '0001', to: '0003' });

describe('BerthPlaces', () => {
  it('keys a step by its section, stop pattern and berths', () => {
    expect(key).toBe('87701>86021|sp|Q1|0001>0003');
  });

  it('places a step once three trains have made it, at their median', () => {
    const places = new BerthPlaces();
    places.add(key, 0.4, T0);
    places.add(key, 0.5, T0);
    expect(places.place(key)).toBeUndefined();
    places.add(key, 0.9, T0);
    expect(places.place(key)).toBe(0.5);
    places.add(key, 0.6, T0);
    expect(places.place(key)).toBe(0.55);
    expect(places.stats).toEqual({ steps: 1, placed: 1, places: 4 });
  });

  it('keeps the nine most recent places', () => {
    const places = new BerthPlaces();
    for (let i = 0; i < 9; i++) places.add(key, 0.1, T0);
    for (let i = 0; i < 9; i++) places.add(key, 0.8, T0);
    expect(places.place(key)).toBe(0.8);
    expect(places.stats).toEqual({ steps: 1, placed: 1, places: 9 });
  });

  it('turns down a place off the section', () => {
    const places = new BerthPlaces();
    expect(places.add(key, -0.1, T0)).toBe(false);
    expect(places.add(key, 1.1, T0)).toBe(false);
    expect(places.add(key, Number.NaN, T0)).toBe(false);
    expect(places.dirty).toBe(false);
  });

  it('saves and restores, forgetting steps not made for months', () => {
    const places = new BerthPlaces();
    const old = berthKey(leg, { area: 'Q1', from: '0003', to: '0005' });
    for (const x of [0.2, 0.25, 0.3]) places.add(key, x, T0);
    places.add(old, 0.7, T0 - 90 * 24 * 60 * 60_000);
    expect(places.dirty).toBe(true);
    const state = places.exportState(T0);
    expect(places.dirty).toBe(false);
    expect(state.places).toEqual({ [key]: [T0, 2000, 2500, 3000] });
    expect(places.stats).toEqual({ steps: 1, placed: 1, places: 3 });

    const back = new BerthPlaces();
    expect(back.importState(JSON.parse(JSON.stringify(state)) as BerthPlacesState)).toBe(1);
    expect(back.place(key)).toBe(0.25);
    expect(back.stats).toEqual({ steps: 1, placed: 1, places: 3 });
  });

  it('restores nothing from another version or bad values', () => {
    const back = new BerthPlaces();
    expect(back.importState({ version: 2, savedAt: T0, places: { [key]: [T0, 1000] } } as unknown as BerthPlacesState)).toBe(0);
    expect(back.importState({ version: 1, savedAt: T0, places: { a: [T0], b: [T0, 20_000], c: [T0, Number.NaN] } } as unknown as BerthPlacesState)).toBe(0);
    expect(back.stats).toEqual({ steps: 0, placed: 0, places: 0 });
  });
});

describe('runProfile', () => {
  const through = { startsStopped: false, endsStopped: false, accel: 0.5, brake: 0.6 };
  const stopToStop = { startsStopped: true, endsStopped: true, accel: 0.5, brake: 0.6 };

  it('at one speed, the share of the way is the share of the time', () => {
    expect(shareAt(10_000, 600_000, through, 150_000)).toBeCloseTo(0.25, 6);
    expect(timeAtShare(10_000, 600_000, through, 0.25)).toBeCloseTo(150_000, -2);
  });

  it('pulling away and braking, early on it has gone less far; the two agree', () => {
    expect(shareAt(10_000, 600_000, stopToStop, 30_000)).toBeLessThan(0.05);
    for (const share of [0.1, 0.5, 0.95]) {
      expect(shareAt(10_000, 600_000, stopToStop, timeAtShare(10_000, 600_000, stopToStop, share))).toBeCloseTo(share, 4);
    }
    expect(shareAt(10_000, 600_000, stopToStop, 700_000)).toBe(1);
  });

  it('as drawn, a run eases off over its last moments and is not there before a report says so', () => {
    expect(drawnShareAt(10_000, 600_000, stopToStop, 300_000)).toBe(shareAt(10_000, 600_000, stopToStop, 300_000));
    expect(drawnShareAt(10_000, 600_000, stopToStop, 590_000)).toBeLessThan(shareAt(10_000, 600_000, stopToStop, 590_000));
    expect(drawnShareAt(10_000, 600_000, stopToStop, 700_000)).toBeLessThan(1);
  });
});
