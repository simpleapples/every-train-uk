// What a train is and what it offers, from its schedule's CIF codes: unit
// class from the timing load, top speed, first class, catering, sleepers and
// reservations. Code meanings: Open Rail Data wiki, "CIF Codes" and
// "Schedule Records".

import type { ScheduleInfo, ServiceCodes } from './timetable.ts';

export interface ServiceDetails {
  /** "Class 390 Pendolino", or the kind of train when the class is unknown. */
  stock?: string;
  /** What to draw: a high-speed train, a multiple unit, or a locomotive and what it hauls. */
  kind?: 'high-speed' | 'unit' | 'loco' | 'tube';
  traction?: 'electric' | 'diesel';
  /**
   * The class the page draws the train as: its own number, the first of a
   * group of classes that look alike, 43 for a High Speed Train, or a Tube
   * stock. Unset when the class is not known well enough to draw.
   */
  drawClass?: string;
  /** Electric from a third (or fourth) rail only: no pantograph. */
  thirdRail?: boolean;
  /** Timetabled maximum speed. */
  maxMph?: number;
  /** Planned trailing load of a locomotive-hauled train. */
  tonnes?: number;
  features: Feature[];
}

export type FeatureId = 'first' | 'sleeper' | 'buffet' | 'trolley' | 'hot-food' | 'restaurant' | 'meal' | 'reservations' | 'bike' | 'air-con';
export interface Feature {
  id: FeatureId;
  label: string;
}

const POWER: Record<string, string> = {
  D: 'Diesel locomotive',
  E: 'Electric locomotive',
  ED: 'Electro-diesel locomotive',
  EML: 'Electric unit and locomotive',
  EMU: 'Electric multiple unit',
  DMU: 'Diesel multiple unit',
  DEM: 'Diesel multiple unit',
  HST: 'High Speed Train',
};

// Timing loads that stand for a class (or group of classes) rather than giving its number.
const DMU_LOADS: Record<string, string> = {
  '69': '172', A: '141–144', E: '158/168/170/175', N: '165', S: '150/153/155/156', T: '165/166', V: '220/221', X: '159',
};
const EMU_LOADS: Record<string, string> = { '0': '380', '506': '350', E: '458' };

const FAMILIES: Record<string, string> = {
  '150': 'Sprinter', '150/153/155/156': 'Sprinter', '153': 'Super Sprinter', '155': 'Super Sprinter', '156': 'Super Sprinter',
  '158': 'Express Sprinter', '165': 'Networker Turbo', '165/166': 'Networker Turbo', '166': 'Networker Turbo',
  '170': 'Turbostar', '171': 'Turbostar', '172': 'Turbostar', '175': 'Coradia', '180': 'Adelante', '185': 'Desiro',
  '195': 'Civity', '196': 'Civity', '197': 'Civity', '220': 'Voyager', '220/221': 'Voyager', '221': 'Super Voyager',
  '222': 'Meridian', '231': 'FLIRT', '373': 'e300', '374': 'e320', '373/374': 'e300 or e320', '331': 'Civity', '345': 'Aventra', '350': 'Desiro', '357': 'Electrostar',
  '360': 'Desiro', '375': 'Electrostar', '376': 'Electrostar', '377': 'Electrostar', '378': 'Capitalstar',
  '379': 'Electrostar', '380': 'Desiro', '385': 'AT200', '387': 'Electrostar', '390': 'Pendolino', '395': 'Javelin',
  '397': 'Civity', '398': 'Citylink', '399': 'Citylink', '444': 'Desiro', '450': 'Desiro', '458': 'Juniper',
  '465': 'Networker', '466': 'Networker', '700': 'Desiro City', '701': 'Arterio', '707': 'Desiro City', '710': 'Aventra',
  '717': 'Desiro City', '720': 'Aventra', '730': 'Aventra', '745': 'FLIRT', '755': 'FLIRT', '756': 'FLIRT',
  '800': 'AT300', '801': 'AT300', '802': 'AT300', '803': 'AT300', '805': 'AT300', '807': 'AT300', '810': 'AT300',
};
// Operators' own names for their Hitachi AT300s, by ATOC code and class.
const BRANDS: Record<string, string> = {
  'GR 800': 'Azuma', 'GR 801': 'Azuma', 'GW 800': 'Intercity Express Train', 'GW 802': 'Intercity Express Train',
  'TP 802': 'Nova 1', 'HT 802': 'Paragon', 'VT 805': 'Evero', 'VT 807': 'Evero', 'EM 810': 'Aurora',
};

const CATERING: Record<string, Feature> = {
  C: { id: 'buffet', label: 'Buffet' },
  F: { id: 'restaurant', label: 'First class restaurant' },
  H: { id: 'hot-food', label: 'Hot food' },
  M: { id: 'meal', label: 'First class meal' },
  R: { id: 'restaurant', label: 'Restaurant' },
  T: { id: 'trolley', label: 'Trolley' },
};
// Only the ones that stop you boarding; "recommended" and "possible" are noise.
const RESERVATIONS: Record<string, Feature> = {
  A: { id: 'reservations', label: 'Reservations required' },
  E: { id: 'bike', label: 'Bike reservations required' },
};

// Classes whose saloons are air-conditioned, and groups of classes that all are; the
// timetable doesn't say, so it goes by class. Not listed: those without it (Sprinters,
// 165s, 313-321s, 376s, 455s, 465s and 466s) and those not checked.
const AIR_CONDITIONED = new Set([
  '331', '333', '345', '350', '357', '360', '373', '374', '375', '377', '378', '379', '380', '385', '387', '390',
  '395', '397', '444', '450', '458', '700', '701', '707', '710', '717', '720', '730', '745', '755', '756', '777',
  '800', '801', '802', '803', '805', '807', '810',
  '158', '159', '166', '168', '170', '171', '172', '175', '180', '185', '195', '196', '197', '220', '221', '222', '231',
  '158/168/170/175', '220/221', '373/374',
]);
const AIR_CON: Feature = { id: 'air-con', label: 'Air-conditioned' };

// Electric units that only pick up from a third rail (Southern region, Merseyrail, Island Line).
const THIRD_RAIL = /^(375|376|377|444|450|455|456|458|465|466|483|484|507|508|701|707|777)$/;
// Groups of classes that look alike enough to draw as their first; the others
// ("158/168/170/175") are not drawn as any one of them. Eurostar's two fleets
// don't look alike, but the timetable never says which: drawn as the e320,
// most of the fleet.
const DRAW_GROUPS: Record<string, string> = { '150/153/155/156': '150', '165/166': '165', '220/221': '220', '373/374': '374' };
const drawClassOf = (cls: string | undefined, power: string | undefined) =>
  power === 'HST' ? '43' : cls && (/^\d{3}$/.test(cls) ? cls : DRAW_GROUPS[cls]);

// Classes drawn with a streamlined nose.
const HIGH_SPEED = /^(220|221|222|373|374|390|395|80\d|810|220\/221|373\/374)$/;

export function describeService(info: ScheduleInfo | undefined): ServiceDetails | undefined {
  const c = info?.service;
  if (!c) return undefined;
  const hauled = c.power === 'D' || c.power === 'E' || c.power === 'ED';
  const cls = classOf(c) ?? eurostarClass(info);
  const features = [
    c.seating === 'B' ? { id: 'first', label: 'First class' } as const : undefined,
    c.sleepers ? { id: 'sleeper', label: 'Sleeper' } as const : undefined,
    ...[...(c.catering ?? '')].map((k) => CATERING[k]),
    RESERVATIONS[c.reservations ?? ''],
    // An HST's Mark 3 coaches are air-conditioned too.
    c.power === 'HST' || (cls && AIR_CONDITIONED.has(cls)) ? AIR_CON : undefined,
  ].filter((f): f is Feature => Boolean(f));
  const details: ServiceDetails = {
    stock: cls ? classLabel(cls, info.atoc) : c.power && POWER[c.power],
    drawClass: drawClassOf(cls, c.power),
    kind: c.power === 'HST' || (cls && HIGH_SPEED.test(cls)) ? 'high-speed' : hauled || c.power === 'EML' ? 'loco' : c.power ? 'unit' : undefined,
    traction: c.power === 'E' || c.power === 'EMU' || c.power === 'EML' ? 'electric' : c.power ? 'diesel' : undefined,
    thirdRail: cls && THIRD_RAIL.test(cls) ? true : undefined,
    maxMph: Number(c.speed) || undefined,
    tonnes: hauled ? Number(c.timingLoad) || undefined : undefined,
    features,
  };
  return details.stock || details.maxMph || features.length ? details : undefined;
}

function classOf(c: ServiceCodes): string | undefined {
  const load = c.timingLoad ?? '';
  if (c.power === 'EMU') return EMU_LOADS[load] ?? (/^\d{3}$/.test(load) ? load : undefined);
  if (c.power === 'DMU' || c.power === 'DEM') return DMU_LOADS[load] ?? (/^\d{3}$/.test(load) ? load : undefined);
  return undefined;
}

// Eurostar's schedules give no timing load. Only its e320s (374) run to the
// Netherlands; to Paris and Brussels it may be either fleet.
function eurostarClass(info: ScheduleInfo): string | undefined {
  if (info.atoc !== 'ES' || info.service?.power !== 'EMU') return undefined;
  return /Amsterdam|Rotterdam/.test(`${info.origin} ${info.destination}`) ? '374' : '373/374';
}

function classLabel(cls: string, atoc: string): string {
  const name = BRANDS[`${atoc} ${cls}`] ?? FAMILIES[cls];
  return name ? `Class ${cls} ${name}` : `Class ${cls}`;
}
