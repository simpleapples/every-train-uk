import { describe, expect, it } from 'vitest';
import { parseLocation, readLocation, StationNames } from '../src/tfl/location.ts';

const data = {
  lines: {
    northern: { routes: [['EAC', 'KEN', 'OVL', 'KXX', 'ANG']] },
    jubilee: { routes: [['BST', 'SJW', 'SWC']] },
    district: { routes: [['EPK', 'EPY', 'WIP', 'WIM']] },
    circle: { routes: [['PAC', 'ERC', 'PAH', 'ALD']] },
    'hammersmith-city': { routes: [['PAH', 'ERC', 'ADE']] },
    central: { routes: [['SPU', 'BNK']] },
  },
  stations: {
    EAC: { name: 'Elephant & Castle' },
    KEN: { name: 'Kennington' },
    OVL: { name: 'Oval' },
    KXX: { name: "King's Cross St. Pancras" },
    ANG: { name: 'Angel' },
    BST: { name: 'Baker Street' },
    SJW: { name: "St. John's Wood" },
    SWC: { name: 'Swiss Cottage' },
    EPK: { name: 'Elm Park' },
    EPY: { name: 'East Putney' },
    WIP: { name: 'Wimbledon Park' },
    WIM: { name: 'Wimbledon' },
    PAC: { name: 'Paddington' },
    PAH: { name: 'Paddington (H&C Line)-Underground' },
    ERC: { name: 'Edgware Road' },
    ALD: { name: 'Aldgate' },
    ADE: { name: 'Aldgate East' },
    SPU: { name: "St. Paul's" },
    BNK: { name: 'Bank' },
  },
};
const names = new StationNames(data);

describe('TfL location text', () => {
  it('reads a train at a station, with or without its platform', () => {
    expect(parseLocation(names, 'northern', 'At Kennington Platform 2')).toEqual({ kind: 'at', station: 'KEN' });
    expect(parseLocation(names, 'northern', 'At Oval')).toEqual({ kind: 'at', station: 'OVL' });
    expect(parseLocation(names, 'northern', 'At Kings Cross P7')).toEqual({ kind: 'at', station: 'KXX' });
  });

  it('reads a train between stations, though names have "and" in them', () => {
    expect(parseLocation(names, 'northern', 'Between Kennington and Elephant and Castle')).toEqual({ kind: 'between', from: 'KEN', to: 'EAC' });
    expect(parseLocation(names, 'northern', 'Between Elephant and Castle and Kennington')).toEqual({ kind: 'between', from: 'EAC', to: 'KEN' });
    expect(parseLocation(names, 'northern', 'Between Angel and Kings Cross')).toEqual({ kind: 'between', from: 'ANG', to: 'KXX' });
  });

  it('reads a train approaching or leaving a station', () => {
    expect(parseLocation(names, 'northern', 'Approaching Oval Platform 1')).toEqual({ kind: 'approaching', to: 'OVL' });
    expect(parseLocation(names, 'northern', 'Left Oval')).toEqual({ kind: 'left', from: 'OVL' });
    expect(parseLocation(names, 'northern', 'Departed Angel')).toEqual({ kind: 'left', from: 'ANG' });
  });

  it('takes "P" only for a platform number, not a word of the name', () => {
    expect(parseLocation(names, 'district', 'At Wimbledon Park Platform 1')).toEqual({ kind: 'at', station: 'WIP' });
    expect(parseLocation(names, 'district', 'Left Wimbledon Park')).toEqual({ kind: 'left', from: 'WIP' });
    expect(parseLocation(names, 'district', 'At East Putney')).toEqual({ kind: 'at', station: 'EPY' });
    expect(parseLocation(names, 'district', 'Approaching Elm Park, platform 2')).toEqual({ kind: 'approaching', to: 'EPK' });
    expect(parseLocation(names, 'central', "At St. Paul's Platform 1")).toEqual({ kind: 'at', station: 'SPU' });
  });

  it('reads the other wordings TfL uses', () => {
    expect(parseLocation(names, 'northern', 'Departing Oval')).toEqual({ kind: 'left', from: 'OVL' });
    expect(parseLocation(names, 'northern', 'Arriving At Oval')).toEqual({ kind: 'approaching', to: 'OVL' });
    expect(parseLocation(names, 'northern', 'In between Oval and Kennington')).toEqual({ kind: 'between', from: 'OVL', to: 'KEN' });
  });

  it('tells apart two stations of one name on a line', () => {
    expect(parseLocation(names, 'circle', 'At Paddington (Suburban) Platform 16')).toEqual({ kind: 'at', station: 'PAH' });
    expect(parseLocation(names, 'circle', 'At Paddington Platform 1')).toEqual({ kind: 'at', station: 'PAC' });
    expect(parseLocation(names, 'hammersmith-city', 'At Paddington (Suburban)')).toEqual({ kind: 'at', station: 'PAH' });
  });

  it("matches TfL's misspellings, and only the line's own stations", () => {
    // Aldgate is a station, just not a Hammersmith & City one: not Aldgate East.
    expect(parseLocation(names, 'hammersmith-city', 'At Aldgate Platform 4')).toBeUndefined();
    expect(parseLocation(names, 'jubilee', 'Between St. John Wood and Baker Street')).toEqual({ kind: 'between', from: 'SJW', to: 'BST' });
    expect(parseLocation(names, 'northern', 'At Baker Street')).toBeUndefined();
    expect(parseLocation(names, 'northern', 'North of Kennington')).toBeUndefined();
  });

  const T = '2026-12-01T09:00:00Z', T2 = '2026-12-01T09:00:30Z';

  it('takes "At Platform" as the station whose prediction says it, when that is the next', () => {
    const read = readLocation(names, 'northern', [
      { naptanId: 'KXX', currentLocation: 'At Oval Platform 1', due: 200, timestamp: T },
      { naptanId: 'OVL', currentLocation: 'At Platform', due: 10, timestamp: T2 },
    ]);
    expect(read).toEqual({ loc: { kind: 'at', station: 'OVL' }, ts: Date.parse(T2) });
    expect(readLocation(names, 'northern', [{ naptanId: 'OVL' }])).toBeUndefined();
  });

  it('goes by what most predictions say, the soonest on a tie', () => {
    // A stale "At Platform" on a later station does not count.
    const read = readLocation(names, 'northern', [
      { naptanId: 'KXX', currentLocation: 'At Platform', due: 300, timestamp: T },
      { naptanId: 'ANG', currentLocation: 'Departed Oval', due: 400, timestamp: T },
      { naptanId: 'KEN', currentLocation: 'Departed Oval', due: 100, timestamp: T2 },
    ]);
    expect(read).toEqual({ loc: { kind: 'left', from: 'OVL' }, ts: Date.parse(T2) });
    const tie = readLocation(names, 'northern', [
      { naptanId: 'ANG', currentLocation: 'At Oval', due: 400, timestamp: T },
      { naptanId: 'KEN', currentLocation: 'Between Oval and Kennington', due: 100, timestamp: T },
    ]);
    expect(tie?.loc).toEqual({ kind: 'between', from: 'OVL', to: 'KEN' });
  });
});
