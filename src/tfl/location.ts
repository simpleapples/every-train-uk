// Where TfL says an Underground train is, from the location text that comes
// with each of its predictions: "At Oxford Circus Platform 2", "Between Bond
// Street and Oxford Circus", "Approaching Oxford Circus", "Left Bond Street".
//
// The text comes from the Underground's signalling, so it says where the
// train is rather than when it is expected; but only to the station or the
// section, and only as fresh as the prediction it came with. Overground,
// Elizabeth line and DLR predictions carry none.

export type TflLocation =
  | { kind: 'at'; station: string }
  | { kind: 'between'; from?: string; to: string }
  | { kind: 'approaching'; to: string }
  | { kind: 'left'; from: string };

interface Stations {
  lines: Record<string, { routes: string[][] }>;
  stations: Record<string, { name: string }>;
}

interface Named {
  key: string;
  /** The name without any bracketed part, normalised. */
  base: string;
  /** Whether the name has a bracketed part: "Paddington (H&C Line)". */
  qualified: boolean;
}

/** A line's stations by name, as TfL's location text spells them. */
export class StationNames {
  #byLine = new Map<string, Named[]>();
  /** Every station on any line, by normalised name. */
  #anywhere = new Set<string>();
  #data: Stations;

  constructor(data: Stations) {
    this.#data = data;
    for (const line of Object.values(data.lines)) {
      for (const route of line.routes) for (const key of route) if (data.stations[key]) this.#anywhere.add(split(data.stations[key].name).base);
    }
  }

  /** The station on this line a name means, if exactly one fits. */
  key(lineId: string, name: string): string | undefined {
    const names = this.#names(lineId);
    const { base, qualified } = split(name);
    if (!base) return undefined;
    const same = names.filter((s) => s.base === base);
    // Two of a name on one line: "Paddington (Suburban)" is the one with a bracketed name.
    if (same.length) return same.length === 1 ? same[0].key : same.find((s) => s.qualified === qualified)?.key;
    // A station, but not this line's ("Aldgate" to a Hammersmith & City train).
    if (this.#anywhere.has(base)) return undefined;
    // "Kings Cross" for King's Cross St. Pancras.
    const prefix = new Set(names.filter((s) => s.base.startsWith(`${base} `) || base.startsWith(`${s.base} `)).map((s) => s.key));
    if (prefix.size === 1) return [...prefix][0];
    // Misspellings ("St. John Wood").
    const close = new Set(names.filter((s) => base.length >= 8 && Math.abs(s.base.length - base.length) <= 2 && editDistance(s.base, base) <= 2).map((s) => s.key));
    return close.size === 1 ? [...close][0] : undefined;
  }

  #names(lineId: string): Named[] {
    let names = this.#byLine.get(lineId);
    if (!names) {
      const keys = new Set((this.#data.lines[lineId]?.routes ?? []).flat());
      names = [...keys].filter((key) => this.#data.stations[key]).map((key) => ({ key, ...split(this.#data.stations[key].name) }));
      this.#byLine.set(lineId, names);
    }
    return names;
  }
}

// "Platform 2", ", platform 1", "P7"; not a station's own word ("Wimbledon Park").
const PLATFORM = String.raw`(?:,?\s+(?:Platform\b|P\d).*)?`;
const AT = new RegExp(`^At (.+?)${PLATFORM}$`, 'i');
const APPROACHING = new RegExp(`^(?:Approaching|Arriving(?: At)?) (.+?)${PLATFORM}$`, 'i');
const LEFT = new RegExp(`^(?:Left|Departed|Departing|Leaving) (.+?)${PLATFORM}$`, 'i');
const BETWEEN = /^(?:In )?Between /i;

type Predicted = { naptanId: string; currentLocation?: string; timestamp?: string; due?: number };

/**
 * Where a train is, from the location text on its predictions, and when TfL
 * made the latest prediction saying so. Its predictions mostly say the same,
 * but some can be a step behind the others, and the one for the station it
 * is standing at says "At Platform": that counts when it is the soonest, and
 * otherwise the text most of them carry (the soonest one's, on a tie).
 */
export function readLocation(names: StationNames, lineId: string, predictions: Predicted[]): { loc: TflLocation; ts: number } | undefined {
  const text = (p: Predicted) => p.currentLocation?.trim() ?? '';
  const soonest = [...predictions].sort((a, b) => (a.due ?? 0) - (b.due ?? 0));
  const madeAt = (ps: Predicted[]) => Math.max(...ps.map((p) => Date.parse(p.timestamp ?? '')).filter(Number.isFinite));
  const first = soonest[0];
  if (first && /^At Platform\b/i.test(text(first))) return { loc: { kind: 'at', station: first.naptanId }, ts: madeAt([first]) };
  const counts = new Map<string, number>();
  for (const p of soonest) if (text(p) && !/^At Platform\b/i.test(text(p))) counts.set(text(p), (counts.get(text(p)) ?? 0) + 1);
  // Map order is the soonest first, and the sort keeps ties in that order.
  const said = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  const loc = said ? parseLocation(names, lineId, said) : undefined;
  return loc && { loc, ts: madeAt(predictions.filter((p) => text(p) === said)) };
}

/** One location text, against the line's stations; undefined if it names none of them. */
export function parseLocation(names: StationNames, lineId: string, text: string): TflLocation | undefined {
  let m = AT.exec(text);
  if (m) {
    const station = names.key(lineId, m[1]);
    return station ? { kind: 'at', station } : undefined;
  }
  if (BETWEEN.test(text)) {
    // Station names have "and" in them too (Elephant and Castle): try each split.
    const rest = text.replace(BETWEEN, '');
    for (let i = rest.indexOf(' and '); i >= 0; i = rest.indexOf(' and ', i + 1)) {
      const to = names.key(lineId, rest.slice(i + ' and '.length));
      if (!to) continue;
      const from = names.key(lineId, rest.slice(0, i));
      if (from || rest.indexOf(' and ', i + 1) < 0) return { kind: 'between', from, to };
    }
    return undefined;
  }
  m = APPROACHING.exec(text);
  if (m) {
    const to = names.key(lineId, m[1]);
    return to ? { kind: 'approaching', to } : undefined;
  }
  m = LEFT.exec(text);
  if (m) {
    const from = names.key(lineId, m[1]);
    return from ? { kind: 'left', from } : undefined;
  }
  return undefined;
}

function split(name: string): { base: string; qualified: boolean } {
  return { base: normalise(name.replace(/\(.*?\)/g, ' ')), qualified: /\(.*?\)/.test(name) };
}

function normalise(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/'/g, '')
    .replace(/[.,-]/g, ' ')
    .replace(/\b(underground|station|rail|dlr)\b/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ');
}

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
