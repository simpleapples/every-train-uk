import { describe, expect, it } from 'vitest';
import { describeService } from '../src/schedule/service.ts';
import type { ScheduleInfo, ServiceCodes } from '../src/schedule/timetable.ts';

const info = (atoc: string, service?: ServiceCodes): ScheduleInfo => ({ uid: 'C10001', date: '2026-11-01', atoc, origin: 'A', destination: 'B', service });

describe('describeService', () => {
  it('names the unit class from the timing load, with top speed and facilities', () => {
    expect(describeService(info('VT', { power: 'EMU', timingLoad: '390', speed: '125', seating: 'B', catering: 'T', reservations: 'S' }))).toEqual({
      stock: 'Class 390 Pendolino',
      drawClass: '390',
      kind: 'high-speed',
      traction: 'electric',
      maxMph: 125,
      tonnes: undefined,
      features: [{ id: 'first', label: 'First class' }, { id: 'trolley', label: 'Trolley' }, { id: 'air-con', label: 'Air-conditioned' }],
    });
  });

  it('says a train is air-conditioned by its class, never when the class is unknown or has none', () => {
    const airCon = (c: ServiceCodes) => describeService(info('ZZ', c))?.features.some((f) => f.id === 'air-con');
    expect(airCon({ power: 'EMU', timingLoad: '377' })).toBe(true);
    expect(airCon({ power: 'DMU', timingLoad: 'E' })).toBe(true); // 158, 168, 170 and 175 all have it
    expect(airCon({ power: 'HST' })).toBe(true);
    expect(airCon({ power: 'EMU', timingLoad: '455' })).toBe(false);
    expect(airCon({ power: 'EMU', timingLoad: '376' })).toBe(false);
    expect(airCon({ power: 'DMU', timingLoad: 'S' })).toBe(false); // Sprinters
    expect(airCon({ power: 'DMU', timingLoad: 'T' })).toBe(false); // 165s haven't, 166s have
    expect(airCon({ power: 'EMU', speed: '100' })).toBe(false); // class not known
    expect(airCon({ power: 'D', timingLoad: '1600' })).toBe(false);
  });

  it("uses an operator's own name for its Hitachi trains", () => {
    expect(describeService(info('GR', { power: 'EMU', timingLoad: '800' }))?.stock).toBe('Class 800 Azuma');
    expect(describeService(info('GW', { power: 'DMU', timingLoad: '800' }))?.stock).toBe('Class 800 Intercity Express Train');
    expect(describeService(info('LD', { power: 'EMU', timingLoad: '803' }))?.stock).toBe('Class 803 AT300');
  });

  it('reads the letter codes that stand for classes', () => {
    expect(describeService(info('NT', { power: 'DMU', timingLoad: 'S' }))?.stock).toBe('Class 150/153/155/156 Sprinter');
    expect(describeService(info('EM', { power: 'DMU', timingLoad: 'E' }))?.stock).toBe('Class 158/168/170/175');
    expect(describeService(info('SN', { power: 'EMU', timingLoad: '0' }))?.stock).toBe('Class 380 Desiro');
    // Accelerated timings, not a class.
    expect(describeService(info('SW', { power: 'EMU', timingLoad: 'AT' }))?.stock).toBe('Electric multiple unit');
  });

  it('gives the planned load of a hauled train, never a class', () => {
    expect(describeService(info('ZZ', { power: 'D', timingLoad: '1600', speed: '060' }))).toEqual({
      stock: 'Diesel locomotive',
      kind: 'loco',
      traction: 'diesel',
      maxMph: 60,
      tonnes: 1600,
      features: [],
    });
  });

  it('lists sleepers, catering and compulsory reservations', () => {
    expect(describeService(info('CS', { power: 'E', seating: 'B', sleepers: 'B', catering: 'CF', reservations: 'A' }))?.features.map((f) => f.label)).toEqual([
      'First class',
      'Sleeper',
      'Buffet',
      'First class restaurant',
      'Reservations required',
    ]);
  });

  it('says what to draw: high-speed train, multiple unit or locomotive, electric or diesel', () => {
    const kind = (atoc: string, c: ServiceCodes) => {
      const s = describeService(info(atoc, c));
      return `${s?.kind} ${s?.traction}`;
    };
    expect(kind('TL', { power: 'EMU', timingLoad: '700' })).toBe('unit electric');
    expect(kind('NT', { power: 'DMU', timingLoad: 'S' })).toBe('unit diesel');
    expect(kind('XC', { power: 'DMU', timingLoad: 'V' })).toBe('high-speed diesel');
    expect(kind('SR', { power: 'HST' })).toBe('high-speed diesel');
    expect(kind('CS', { power: 'E' })).toBe('loco electric');
    // Third rail only: drawn without a pantograph.
    expect(describeService(info('SW', { power: 'EMU', timingLoad: '701' }))?.thirdRail).toBe(true);
    expect(describeService(info('TL', { power: 'EMU', timingLoad: '700' }))?.thirdRail).toBeUndefined();
  });

  it("draws Eurostar's trains as the e320, saying which fleets it may be", () => {
    const es = (origin: string, destination: string) => describeService({ ...info('ES', { power: 'EMU', speed: '186' }), origin, destination });
    expect(es('London St Pancras International', 'Paris Nord')).toMatchObject({ stock: 'Class 373/374 e300 or e320', drawClass: '374', kind: 'high-speed' });
    expect(es('Amsterdam Centraal', 'London St Pancras International')).toMatchObject({ stock: 'Class 374 e320', drawClass: '374', kind: 'high-speed' });
    expect(es('Amsterdam Centraal', 'London St Pancras International')?.features.map((f) => f.id)).toContain('air-con');
  });

  it('says nothing without codes', () => {
    expect(describeService(info('GR'))).toBeUndefined();
    expect(describeService(undefined)).toBeUndefined();
  });

  it('says which class to draw: its own, one of a group that looks alike, or none', () => {
    const draw = (c: ServiceCodes) => describeService(info('ZZ', c))?.drawClass;
    expect(draw({ power: 'EMU', timingLoad: '377' })).toBe('377');
    expect(draw({ power: 'DMU', timingLoad: 'S' })).toBe('150');
    expect(draw({ power: 'DMU', timingLoad: 'V' })).toBe('220');
    // 158, 168, 170 and 175 look nothing alike.
    expect(draw({ power: 'DMU', timingLoad: 'E' })).toBeUndefined();
    expect(draw({ power: 'HST' })).toBe('43');
    expect(draw({ power: 'D', timingLoad: '1600' })).toBeUndefined();
  });
});
