import { describe, expect, it } from 'vitest';
import { titleCase } from '../src/engine/locations.ts';
import { londonDate, londonTime, Timetable } from '../src/schedule/timetable.ts';

// 2026-10-31 is a Saturday, in GMT (London = UTC).
const DAY = '2026-10-31';
const NOON = Date.UTC(2026, 9, 31, 12, 0, 0);
const MIN = 60_000;

const tiploc = (code: string, stanox: string | null, desc: string) =>
  JSON.stringify({ TiplocV1: { transaction_type: 'Create', tiploc_code: code, stanox, tps_description: desc } });

interface Loc { tiploc: string; arr?: string; dep?: string; pass?: string; pub?: boolean; eng?: string; path?: string; perf?: string; plat?: string }
function schedule(o: { uid: string; stp?: string; atoc?: string; headcode?: string; start?: string; end?: string; days?: string; locs?: Loc[]; segment?: Record<string, string | null> }) {
  return JSON.stringify({
    JsonScheduleV1: {
      CIF_train_uid: o.uid,
      CIF_stp_indicator: o.stp ?? 'P',
      schedule_start_date: o.start ?? '2026-10-01',
      schedule_end_date: o.end ?? '2026-12-01',
      schedule_days_runs: o.days ?? '1111111',
      atoc_code: o.atoc ?? 'GR',
      schedule_segment: o.locs && {
        signalling_id: o.headcode ?? '1S12',
        ...o.segment,
        schedule_location: o.locs.map((l) => ({
          tiploc_code: l.tiploc,
          arrival: l.arr ?? null,
          departure: l.dep ?? null,
          pass: l.pass ?? null,
          public_arrival: l.pub && l.arr ? l.arr.slice(0, 4) : null,
          public_departure: l.pub && l.dep ? l.dep.slice(0, 4) : null,
          engineering_allowance: l.eng ?? null,
          pathing_allowance: l.path ?? null,
          performance_allowance: l.perf ?? null,
          platform: l.plat ?? null,
        })),
      },
    },
  });
}

const TIPLOCS = [
  tiploc('KNGX', '87701', 'LONDON KINGS CROSS'),
  tiploc('WYMONDJ', '86099', 'WYMONDLEY JN'),
  tiploc('STEVNGE', '86021', 'STEVENAGE'),
  tiploc('PBRO', '70011', 'PETERBOROUGH'),
  tiploc('PBROSDG', null, 'PETERBOROUGH SIDINGS'),
];
// Kings Cross 12:00 -> Peterborough 12:50, then on to sidings out of service.
const LNER_LOCS: Loc[] = [
  { tiploc: 'KNGX', dep: '1200', pub: true },
  { tiploc: 'WYMONDJ', pass: '1215H' },
  { tiploc: 'STEVNGE', arr: '1219', dep: '1220', pub: true },
  { tiploc: 'PBRO', arr: '1250', dep: '1252', pub: true },
  { tiploc: 'PBROSDG', arr: '1255' },
];

const load = (lines: string[], dates = [DAY]) => Timetable.fromLines([...TIPLOCS, ...lines], dates, {
  name: (key) => (key === '87701' ? 'London Kings Cross' : undefined),
});

describe('Timetable', () => {
  it('describes a train by schedule id: operator, and its first and last passenger stops', async () => {
    const t = await load([schedule({ uid: 'C10001', locs: LNER_LOCS })]);
    // Station names from the map's own index where it has one, else the timetable's.
    expect(t.byUid('C10001', DAY)).toEqual({ uid: 'C10001', date: DAY, atoc: 'GR', origin: 'London Kings Cross', destination: 'Peterborough' });
    expect(t.byUid('C10001', '2026-11-01')).toBeUndefined();
  });

  it("keeps the schedule's codes for the train itself", async () => {
    const segment = { CIF_power_type: 'EMU', CIF_timing_load: '800', CIF_speed: '125', CIF_train_class: 'B', CIF_sleepers: null, CIF_catering_code: 'T ', CIF_reservations: '' };
    const t = await load([schedule({ uid: 'C10001', locs: LNER_LOCS, segment })]);
    expect(t.byUid('C10001', DAY)?.service).toEqual({ power: 'EMU', timingLoad: '800', speed: '125', seating: 'B', catering: 'T' });
  });

  describe('short-notice schedules (VSTP)', () => {
    // Kings Cross 13:00:00 -> Stevenage, through Wymondley Jn at 13:15:30, a light engine.
    const vstp = (transaction = 'Create') => ({
      transaction_type: transaction,
      CIF_train_uid: ' 43876',
      CIF_stp_indicator: 'N',
      schedule_start_date: DAY,
      schedule_end_date: DAY,
      schedule_days_runs: '0000010',
      schedule_segment: [{
        signalling_id: '0Z99',
        atoc_code: '',
        CIF_power_type: 'D',
        CIF_timing_load: '',
        schedule_location: [
          { scheduled_departure_time: '130000', public_departure_time: ' ', CIF_pathing_allowance: ' H', CIF_engineering_allowance: ' ', location: { tiploc: { tiploc_id: 'KNGX' } } },
          { scheduled_pass_time: '131530', location: { tiploc: { tiploc_id: 'WYMONDJ' } } },
          { scheduled_arrival_time: '132000', CIF_platform: '4 ', location: { tiploc: { tiploc_id: 'STEVNGE' } } },
        ],
      }],
    });

    it('adds a schedule made after the extract, with VSTP times and places', async () => {
      const t = await load([schedule({ uid: 'C10001', locs: LNER_LOCS })]);
      expect(t.addVstp(vstp())).toBe(1);
      expect(t.byUid('43876', DAY)).toMatchObject({ uid: '43876', atoc: 'ZZ', origin: 'London Kings Cross', destination: 'Stevenage', service: { power: 'D' } });
      expect(t.match('0Z99', '86099', NOON + 75 * MIN + 30_000)?.uid).toBe('43876');
      expect(t.plannedStops('43876', DAY)?.map((s) => [s.key, s.call])).toEqual([['87701', true], ['86099', false], ['86021', true]]);
      // VSTP pads its allowances with spaces.
      expect(t.plannedStops('43876', DAY)?.map((s) => s.allowanceMs)).toEqual([30_000, undefined, undefined]);
      expect(t.plannedStops('43876', DAY)?.map((s) => s.platform)).toEqual([undefined, undefined, '4']);
    });

    it('removes one again when it is deleted', async () => {
      const t = await load([]);
      t.addVstp(vstp());
      expect(t.addVstp(vstp('Delete'))).toBe(1);
      expect(t.byUid('43876', DAY)).toBeUndefined();
      expect(t.match('0Z99', '87701', NOON + 60 * MIN)).toBeUndefined();
    });
  });

  it('finds a train first seen mid-journey by headcode, place and planned time', async () => {
    const t = await load([schedule({ uid: 'C10001', locs: LNER_LOCS }), schedule({ uid: 'C10002', headcode: '1S12', locs: LNER_LOCS.map((l) => ({ ...l, dep: l.dep?.replace('12', '14'), arr: l.arr?.replace('12', '14'), pass: l.pass?.replace('12', '14') })) })]);
    expect(t.match('1S12', '86021', NOON + 20 * MIN)?.uid).toBe('C10001');
    expect(t.match('1S12', '86021', NOON + 140 * MIN)?.uid).toBe('C10002');
    // Passing times count too (12:15½ at Wymondley).
    expect(t.match('1S12', '86099', NOON + 15 * MIN)?.uid).toBe('C10001');
    expect(t.match('1S12', '86021', NOON + 30 * MIN)).toBeUndefined();
    expect(t.match('2S12', '86021', NOON + 20 * MIN)).toBeUndefined();
  });

  it('lists every timed location with planned times, passing points as non-calls', async () => {
    const t = await load([schedule({ uid: 'C10001', locs: LNER_LOCS })]);
    const stops = t.plannedStops('C10001', DAY)!;
    expect(stops.map((s) => [s.key, s.name, s.call])).toEqual([
      ['87701', 'London Kings Cross', true],
      ['86099', 'Wymondley Junction', false],
      ['86021', 'Stevenage', true],
      ['70011', 'Peterborough', true],
      // No STANOX: keyed by TIPLOC.
      ['PBROSDG', 'Peterborough Sidings', false],
    ]);
    expect(stops[0].dep).toBe(NOON);
    expect(stops[1].dep).toBe(NOON + 15.5 * MIN);
    expect(stops[2]).toMatchObject({ arr: NOON + 19 * MIN, dep: NOON + 20 * MIN });
  });

  it("gives the Continent's times, which the timetable has in Central European Time, in London's", async () => {
    const eurostar = (uid: string, locs: Loc[]) => schedule({ uid, atoc: 'ES', headcode: '9I12', locs });
    const t = await Timetable.fromLines([
      ...TIPLOCS,
      tiploc('STPANCI', '63631', 'ST PANCRAS INTL'),
      tiploc('CHUNCTR', '89582', 'EUROTUNNEL BOUNDARY'),
      tiploc('BRUXMID', '00850', 'BRUXELLES MIDI'),
      eurostar('C20001', [{ tiploc: 'STPANCI', dep: '1200', pub: true }, { tiploc: 'CHUNCTR', pass: '1231' }, { tiploc: 'BRUXMID', arr: '1405', pub: true }]),
      // Into Brussels after midnight there, 11:05pm in London.
      eurostar('C20002', [{ tiploc: 'STPANCI', dep: '2130', pub: true }, { tiploc: 'CHUNCTR', pass: '2201' }, { tiploc: 'BRUXMID', arr: '0005', pub: true }]),
    ], [DAY]);
    expect(t.plannedStops('C20001', DAY)!.map((p) => p.arr ?? p.dep)).toEqual([NOON, NOON + 31 * MIN, NOON + 65 * MIN]);
    expect(t.plannedStops('C20002', DAY)!.at(-1)!.arr).toBe(NOON + 11 * 60 * MIN + 5 * MIN);
    expect(t.byUid('C20001', DAY)?.abroad).toBe(true);
  });

  it("keeps freight's times from Calais as they are: London's", async () => {
    const t = await Timetable.fromLines([
      ...TIPLOCS,
      tiploc('CALAFGB', '00712', 'CALAIS FRETHUN (GBRF)'),
      tiploc('CHUNCTR', '89582', 'EUROTUNNEL BOUNDARY'),
      tiploc('DOLANDM', '89590', 'DOLLANDS MOOR'),
      schedule({ uid: 'C30001', atoc: 'ZZ', headcode: '4M91', locs: [{ tiploc: 'CALAFGB', dep: '1110' }, { tiploc: 'CHUNCTR', pass: '1150' }, { tiploc: 'DOLANDM', arr: '1200' }] }),
    ], [DAY]);
    expect(t.plannedStops('C30001', DAY)![0].dep).toBe(NOON - 50 * MIN);
    expect(t.byUid('C30001', DAY)?.abroad).toBe(true);
  });

  it('keeps the platform planned at each location', async () => {
    const locs: Loc[] = [{ ...LNER_LOCS[0], plat: '1A' }, LNER_LOCS[1], { ...LNER_LOCS[2], plat: '' }, { ...LNER_LOCS[3], plat: '3' }, LNER_LOCS[4]];
    const t = await load([schedule({ uid: 'C10001', locs }), schedule({ uid: 'C10002', headcode: '1S14', locs: [{ ...LNER_LOCS[0], plat: '3' }, ...LNER_LOCS.slice(1)] })]);
    expect(t.plannedStops('C10001', DAY)!.map((s) => s.platform)).toEqual(['1A', undefined, undefined, '3', undefined]);
    expect(t.plannedStops('C10002', DAY)![0].platform).toBe('3');
    // Times and calls are where they were.
    expect(t.plannedStops('C10001', DAY)!.map((s) => s.call)).toEqual([true, false, true, true, false]);
  });

  it('adds up the allowances timed into the run on from each location', async () => {
    const locs: Loc[] = [
      { ...LNER_LOCS[0], perf: '1' },
      { ...LNER_LOCS[1], eng: '1H', path: 'H' },
      ...LNER_LOCS.slice(2),
    ];
    const t = await load([schedule({ uid: 'C10001', locs })]);
    expect(t.plannedStops('C10001', DAY)!.map((s) => s.allowanceMs)).toEqual([MIN, 2 * MIN, undefined, undefined, undefined]);
  });

  it('uses an overlay for the day it covers, and drops cancelled runs', async () => {
    const t = await load([
      schedule({ uid: 'C10001', locs: LNER_LOCS }),
      schedule({ uid: 'C10001', stp: 'O', start: DAY, end: DAY, locs: LNER_LOCS.slice(0, 3) }),
      schedule({ uid: 'C10003', headcode: '1S14', locs: LNER_LOCS }),
      schedule({ uid: 'C10003', stp: 'C', start: DAY, end: DAY }),
    ]);
    expect(t.byUid('C10001', DAY)?.destination).toBe('Stevenage');
    expect(t.byUid('C10003', DAY)).toBeUndefined();
    expect(t.size).toBe(1);
  });

  it("keeps yesterday's trains only while they are still running after midnight", async () => {
    const overnight: Loc[] = [{ tiploc: 'KNGX', dep: '2340', pub: true }, { tiploc: 'PBRO', arr: '0030', pub: true }];
    const t = await load(
      [schedule({ uid: 'C20001', locs: overnight }), schedule({ uid: 'C10001', locs: LNER_LOCS })],
      ['2026-10-30', DAY],
    );
    expect(t.byUid('C20001', '2026-10-30')).toBeDefined();
    expect(t.byUid('C10001', '2026-10-30')).toBeUndefined();
    expect(t.byUid('C10001', DAY)).toBeDefined();
    // Times run on past midnight.
    expect(t.plannedStops('C20001', '2026-10-30')!.at(-1)!.arr).toBe(Date.UTC(2026, 9, 31, 0, 30));
  });

  it('only keeps schedules that run on that day of the week', async () => {
    // Saturday is the sixth day in schedule_days_runs.
    const t = await load([schedule({ uid: 'C10001', days: '1111101', locs: LNER_LOCS })]);
    expect(t.size).toBe(0);
  });
});

describe('London time', () => {
  it('converts timetable times in summer time and in winter', () => {
    expect(londonTime('2026-07-01', 12 * 60 * 2)).toBe(Date.UTC(2026, 6, 1, 11, 0));
    expect(londonTime(DAY, 12 * 60 * 2)).toBe(NOON);
  });

  it('writes upper-case names in title case, spelling out short forms and keeping operator abbreviations', () => {
    expect(titleCase('TONBRIDGE WEST YARD GBRF')).toBe('Tonbridge West Yard GBRf');
    expect(titleCase('ST MARY CRAY JN')).toBe('St Mary Cray Junction');
    // Short forms spelt out, codes kept in capitals, "St" and apostrophes left alone.
    expect(titleCase('HEATON STH JN.')).toBe('Heaton South Junction');
    expect(titleCase('OXMARSH L.C.')).toBe('Oxmarsh Level Crossing');
    expect(titleCase('CLAPHAM JN. CAR. M.D.')).toBe('Clapham Junction Carriage Maintenance Depot');
    expect(titleCase('BARNETBY DOWN RECP SDGS')).toBe('Barnetby Down Reception Sidings');
    expect(titleCase('MARYPORT SIGNAL MS35')).toBe('Maryport Signal MS35');
    expect(titleCase('LIVERPOOL EURO METAL(MDHC)')).toBe('Liverpool Euro Metal(MDHC)');
    expect(titleCase("KING'S LYNN")).toBe("King's Lynn");
    expect(titleCase('ST. JAMES (NEWCASTLE)')).toBe('St James (Newcastle)');
    expect(titleCase('ABERDEEN WATERLOO (GBRF)')).toBe('Aberdeen Waterloo (GBRf)');
  });

  it('gives the London date of an instant', () => {
    // 23:30 UTC on 30 June is already 1 July in London.
    expect(londonDate(Date.UTC(2026, 5, 30, 23, 30))).toBe('2026-07-01');
  });
});
