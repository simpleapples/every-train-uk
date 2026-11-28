import { describe, expect, it } from 'vitest';
import { parseSmart, Smart, type SmartRow } from '../src/engine/smart.ts';

const T = Date.UTC(2026, 10, 28, 12, 0, 0);

describe('parseSmart', () => {
  it('keeps steps between, out of and into berths that make a TRUST event', () => {
    const row = (r: Record<string, string>) => ({ STEPTYPE: 'B', FROMBERTH: '0001', TOBERTH: '0003', STANOX: '87701', EVENT: 'B', BERTHOFFSET: '+12', TD: 'Q1', ...r });
    expect(parseSmart({
      BERTHDATA: [
        row({}),
        row({ STEPTYPE: 'F', TOBERTH: '' }),
        row({ STEPTYPE: 'T', FROMBERTH: '', EVENT: 'A', BERTHOFFSET: '-30' }),
        // Not a step this can use, or not an event.
        row({ STEPTYPE: 'C' }),
        row({ STANOX: ' ' }),
        row({ EVENT: ' ' }),
        row({ BERTHOFFSET: 'x' }),
        row({ STEPTYPE: 'B', TOBERTH: '' }),
      ],
    })).toEqual([
      ['Q1', 'B', '0001', '0003', '87701', 'B', 12],
      ['Q1', 'F', '0001', '', '87701', 'B', 12],
      ['Q1', 'T', '', '0003', '87701', 'A', -30],
    ]);
  });
});

describe('Smart', () => {
  const rows: SmartRow[] = [
    ['Q1', 'B', '0001', '0003', '87701', 'B', 20],
    ['Q1', 'F', '0003', '', '87702', 'D', 0],
    ['Q1', 'T', '', '0005', '87702', 'C', 0],
  ];
  const smart = new Smart(rows);

  it('finds the events a step makes, by both berths or either one', () => {
    expect(smart.size).toBe(3);
    expect(smart.eventsOf({ area: 'Q1', from: '0001', to: '0003' })).toEqual([{ stanox: '87701', arrives: false, offsetMs: 20_000 }]);
    expect(smart.eventsOf({ area: 'Q1', from: '0003', to: '0009' })).toEqual([{ stanox: '87702', arrives: false, offsetMs: 0 }]);
    expect(smart.eventsOf({ area: 'Q1', from: '0004', to: '0005' })).toEqual([{ stanox: '87702', arrives: true, offsetMs: 0 }]);
    expect(smart.eventsOf({ area: 'Q2', from: '0001', to: '0003' })).toEqual([]);
  });

  it('times a TRUST report from the step behind it, within the minute TRUST cut it down to', () => {
    const step = { area: 'Q1', from: '0001', to: '0003', descr: '1S12', time: T + 15_000 };
    // Departs 20 s after the step: 35 s into the minute TRUST reports.
    expect(smart.exactTime([step], '87701', false, T)).toBe(T + 35_000);
    // Not in that minute, not that place.
    expect(smart.exactTime([step], '87701', false, T - 60_000)).toBeUndefined();
    expect(smart.exactTime([step], '87701', false, T + 60_000)).toBeUndefined();
    expect(smart.exactTime([step], '87702', false, T)).toBeUndefined();
  });

  it('takes the event as reported first, then either', () => {
    const out = { area: 'Q1', from: '0003', to: '0009', descr: '1S12', time: T + 10_000 };
    const into = { area: 'Q1', from: '0004', to: '0005', descr: '1S12', time: T + 40_000 };
    expect(smart.exactTime([out, into], '87702', true, T)).toBe(T + 40_000);
    expect(smart.exactTime([out, into], '87702', false, T)).toBe(T + 10_000);
    // Reported as an arrival, but SMART only has it departing there: a pass, unless it stopped.
    expect(smart.exactTime([out], '87702', true, T)).toBe(T + 10_000);
    expect(smart.exactTime([out], '87702', true, T, false)).toBeUndefined();
  });

  it('looks through every step, not only those in time order', () => {
    const step = { area: 'Q1', from: '0001', to: '0003', descr: '1S12', time: T + 15_000 };
    const late = { area: 'Q9', from: '0001', to: '0003', descr: '1S12', time: T - 60 * 60_000 };
    expect(smart.exactTime([step, late], '87701', false, T)).toBe(T + 35_000);
  });

  it('says which TD areas make events where, and which steps', () => {
    expect(smart.links('Q1', '87702')).toBe(true);
    expect(smart.links('Q1', '86021')).toBe(false);
    expect(smart.links('Q2', '87701')).toBe(false);
    expect(smart.makesAt({ area: 'Q1', from: '0001', to: '0003' }, '87701')).toBe(true);
    expect(smart.makesAt({ area: 'Q1', from: '0001', to: '0003' }, '87702')).toBe(false);
  });
});
