import { describe, expect, it } from 'vitest';
import { parseTd } from '../src/feeds/tdFeed.ts';

const T = Date.UTC(2026, 10, 28, 12, 0, 0);

describe('parseTd', () => {
  it('keeps berth steps and leaves the rest of the train describer out', () => {
    const body = JSON.stringify([
      { CA_MSG: { time: String(T), area_id: 'Q1', msg_type: 'CA', from: '0001', to: '0003', descr: '1S12' } },
      { SF_MSG: { time: String(T), area_id: 'Q1', msg_type: 'SF', address: '12', data: '0F' } },
      { CC_MSG: { time: String(T), area_id: 'Q1', msg_type: 'CC', to: '0001', descr: '1S12' } },
      { CA_MSG: { time: 'soon', area_id: 'Q1', from: '0001', to: '0003', descr: '1S12' } },
      { CA_MSG: { time: String(T), area_id: 'Q1', from: '0001', descr: '1S12' } },
      null,
    ]);
    expect(parseTd(body, T + 2000)).toEqual([{ time: T, area: 'Q1', from: '0001', to: '0003', descr: '1S12' }]);
  });

  it('takes a time an hour ahead of when it came as UK summer time', () => {
    const body = JSON.stringify({ CA_MSG: { time: String(T + 60 * 60_000), area_id: 'Q1', from: '0001', to: '0003', descr: '1S12' } });
    expect(parseTd(body, T + 2000)[0].time).toBe(T);
  });

  it('throws on a message that is not JSON, for the feed to drop', () => {
    expect(() => parseTd('{', T)).toThrow();
  });
});
