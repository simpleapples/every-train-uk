// What runs on each TfL line, for the train-type card. TfL's feed does not say
// which train is which, so a line that runs two fleets names both. Piccadilly
// line 2024 Stock and the DLR's B23s were still entering service in late 2026.

import type { Feature, ServiceDetails } from '../schedule/service.ts';

const AIR_CON: Feature = { id: 'air-con', label: 'Air-conditioned' };
const tube = (stock: string, drawClass: string): ServiceDetails => ({ stock, drawClass, kind: 'tube', traction: 'electric', features: [] });
const unit = (stock: string, drawClass: string, features: Feature[] = [AIR_CON], thirdRail = false): ServiceDetails =>
  ({ stock, drawClass, kind: 'unit', traction: 'electric', ...(thirdRail && { thirdRail }), features });
// The sub-surface lines and the DLR pick up from the track, not overhead wires.
const subSurface = (stock: string, drawClass: string) => unit(stock, drawClass, [AIR_CON], true);

const LINES: Record<string, ServiceDetails> = {
  bakerloo: tube('1972 Stock', 'lu1972'),
  central: tube('1992 Stock', 'lu1992'),
  jubilee: tube('1996 Stock', 'lu1996'),
  northern: tube('1995 Stock', 'lu1995'),
  piccadilly: tube('1973 Stock', 'lu1973'),
  victoria: tube('2009 Stock', 'lu2009'),
  'waterloo-city': tube('1992 Stock', 'lu1992'),
  circle: subSurface('S7 Stock', 'luS7'),
  district: subSurface('S7 Stock', 'luS7'),
  'hammersmith-city': subSurface('S7 Stock', 'luS7'),
  metropolitan: subSurface('S8 Stock', 'luS8'),
  elizabeth: unit('Class 345 Aventra', '345'),
  liberty: unit('Class 710 Aventra', '710'),
  suffragette: unit('Class 710 Aventra', '710'),
  weaver: unit('Class 710 Aventra', '710'),
  windrush: unit('Class 378 Capitalstar', '378'),
  lioness: unit('Class 378 Capitalstar or 710 Aventra', '710'),
  mildmay: unit('Class 378 Capitalstar or 710 Aventra', '710'),
  dlr: unit('B92, B2K, B07 or B23 stock', 'dlrB07', [], true),
};

export function tflStock(line: string): ServiceDetails | undefined {
  return LINES[line];
}
