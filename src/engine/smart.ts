// SMART, Network Rail's reference table from train describer (TD) berth steps
// to the TRUST events they make: a train stepping from one signal berth to the
// next in a TD area is what arrives or departs at a STANOX, BERTHOFFSET
// seconds after the step. TRUST reports that event cut down to the minute; the
// step behind it says to the second when it happened.

/** A train describer berth step: the train `descr` moved from berth `from` to `to` in TD area `area`. */
export interface BerthStep {
  /** When it stepped (ms since epoch). */
  time: number;
  area: string;
  from: string;
  to: string;
  /** The train's headcode, as the signaller's describer shows it. */
  descr: string;
}

/** One SMART row, compact: [TD area, step type, from berth, to berth, STANOX, event, offset s]. */
export type SmartRow = [area: string, type: string, from: string, to: string, stanox: string, event: string, offsetS: number];

export interface SmartEvent {
  stanox: string;
  /** An arrival (SMART event A or C) rather than a departure (B or D). */
  arrives: boolean;
  /** When the event happens after the step. */
  offsetMs: number;
}

// TRUST cuts an event's time down to the minute.
const MINUTE_MS = 60_000;
const NONE: ReadonlySet<string> = new Set();

/** SMART's BERTHDATA as compact rows: steps between two berths (B), out of one (F) or into one (T). */
export function parseSmart(json: { BERTHDATA?: Record<string, unknown>[] }): SmartRow[] {
  const rows: SmartRow[] = [];
  for (const r of json.BERTHDATA ?? []) {
    const s = (k: string) => (typeof r[k] === 'string' ? (r[k] as string).trim() : '');
    const type = s('STEPTYPE');
    const area = s('TD');
    const stanox = s('STANOX');
    const event = s('EVENT');
    const offsetS = Number(s('BERTHOFFSET'));
    if (!area || !stanox || !'ABCD'.includes(event) || event.length !== 1 || !Number.isFinite(offsetS)) continue;
    if (type === 'B' ? !s('FROMBERTH') || !s('TOBERTH') : type === 'F' ? !s('FROMBERTH') : type === 'T' ? !s('TOBERTH') : true) continue;
    rows.push([area, type, s('FROMBERTH'), s('TOBERTH'), stanox, event, offsetS]);
  }
  return rows;
}

export class Smart {
  #byStep = new Map<string, SmartEvent[]>();
  #areaStanox = new Map<string, Set<string>>();
  readonly size: number;

  constructor(rows: readonly SmartRow[]) {
    let n = 0;
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== 7) continue;
      const [area, type, from, to, stanox, event, offsetS] = row;
      const key = type === 'B' ? `${area}|${from}|${to}` : type === 'F' ? `${area}|${from}|*` : type === 'T' ? `${area}|*|${to}` : undefined;
      if (!key || !Number.isFinite(offsetS)) continue;
      const e: SmartEvent = { stanox, arrives: event === 'A' || event === 'C', offsetMs: offsetS * 1000 };
      const list = this.#byStep.get(key);
      if (list) list.push(e);
      else this.#byStep.set(key, [e]);
      let places = this.#areaStanox.get(area);
      if (!places) this.#areaStanox.set(area, (places = new Set()));
      places.add(stanox);
      n++;
    }
    this.size = n;
  }

  /** The TRUST events a berth step makes. */
  eventsOf(step: Pick<BerthStep, 'area' | 'from' | 'to'>): SmartEvent[] {
    const a = this.#byStep.get(`${step.area}|${step.from}|${step.to}`);
    const f = this.#byStep.get(`${step.area}|${step.from}|*`);
    const t = this.#byStep.get(`${step.area}|*|${step.to}`);
    return !f && !t ? a ?? [] : [...(a ?? []), ...(f ?? []), ...(t ?? [])];
  }

  /** Whether SMART has TD area `area` making events at `stanox`. */
  links(area: string, stanox: string): boolean {
    return this.#areaStanox.get(area)?.has(stanox) ?? false;
  }

  /** The places (STANOX) TD area `area` makes events at. */
  placesOf(area: string): ReadonlySet<string> {
    return this.#areaStanox.get(area) ?? NONE;
  }

  /** Whether a berth step makes any event at `stanox`. */
  makesAt(step: Pick<BerthStep, 'area' | 'from' | 'to'>, stanox: string): boolean {
    return this.eventsOf(step).some((e) => e.stanox === stanox);
  }

  /**
   * When an event TRUST reported at `stanox` for `trustAt` (its time, cut
   * down to the minute) really happened, from the train's own berth steps:
   * the step that makes that event there, within that minute. An arrival or
   * departure as reported if one fits; else, with `either`, the other
   * (TRUST reports some passes as arrivals and some as departures; for a
   * train that stops, the other one is a different moment). Undefined if no
   * step fits.
   */
  exactTime(steps: readonly BerthStep[], stanox: string, arrives: boolean, trustAt: number, either = true): number | undefined {
    let other: number | undefined;
    // In the order they came, which across TD areas is not quite time order: all of them.
    for (let i = steps.length - 1; i >= 0; i--) {
      const s = steps[i];
      for (const e of this.eventsOf(s)) {
        if (e.stanox !== stanox) continue;
        const t = s.time + e.offsetMs;
        if (t < trustAt || t >= trustAt + MINUTE_MS) continue;
        if (e.arrives === arrives) return t;
        if (either) other ??= t;
      }
    }
    return other;
  }
}
