// Builds data/continent.json: Eurostar's track and stations beyond the
// Channel Tunnel, which NaPTAN and the GB track leave out, so its trains can
// be drawn all the way to Paris, Brussels and Amsterdam.
//
// Source: OpenStreetMap's route relations for Eurostar's London services,
// which list the track each one runs on, and its stops. Only what lies east
// of Eurotunnel Boundary (where the GB track ends) is kept; build-track.ts
// adds the lines to the network.
//
// The download is cached in data/cache/.
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { type LonLat, meters, simplify } from './lib/graph.ts';

const CACHE = new URL('../data/cache/eurostar-osm.json', import.meta.url);
const OUT = new URL('../data/continent.json', import.meta.url);
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
// London to Paris, Brussels and Amsterdam, and back: both directions, as
// they may run on different tracks.
const ROUTES = [2905896, 2905798, 2905886, 112662, 8214799, 12109814];
// East of Eurotunnel Boundary (CHUNCTR, 1.0866° E) to beyond Amsterdam.
const BBOX = '48.8,1.09,52.45,5.0';
const TOLERANCE_M = 5;

// The TIPLOCs Eurostar (and freight through the tunnel) is timed at, with the
// stops in the relations (or stations) that are each. Network Rail's names for them are
// abbreviated ("AMSTERDAM C.S.") or wrong (Amsterdam as "carriage sidings").
const STATIONS: Record<string, { name: string; osm: RegExp }> = {
  PARISND: { name: 'Paris Nord', osm: /^(Gare de )?Paris[ -]?(Gare du )?Nord/ },
  LILLE: { name: 'Lille Europe', osm: /^(Gare (de )?)?Lille[ -]Europe/ },
  CALAFGV: { name: 'Calais-Fréthun', osm: /^(Gare (de )?)?Calais ?- ?Fréthun/ },
  CALAFGB: { name: 'Calais-Fréthun (GBRf)', osm: /^(Gare (de )?)?Calais ?- ?Fréthun/ },
  BRUXMID: { name: 'Brussels-Midi', osm: /^(Bruxelles-Midi|Brussel-Zuid)/ },
  ROTTCS: { name: 'Rotterdam Centraal', osm: /^Rotterdam Centraal/ },
  AMSTSCH: { name: 'Schiphol Airport', osm: /^(Schiphol Airport|Luchthaven Schiphol)/ },
  AMSTDAM: { name: 'Amsterdam Centraal', osm: /^Amsterdam Centraal/ },
};

interface Element {
  type: 'node' | 'way';
  id: number;
  lat?: number;
  lon?: number;
  geometry?: { lat: number; lon: number }[];
  tags?: Record<string, string>;
}

async function download(): Promise<Element[]> {
  if (!existsSync(CACHE)) {
    // Plus the stations those relations run through without stopping.
    const query = `[out:json][timeout:180];rel(id:${ROUTES.join(',')})->.r;(way(r.r)(${BBOX});node(r.r)(${BBOX})[name];`
      + `node["railway"="station"]["name"~"Lille.Europe|Fréthun|Schiphol"](${BBOX}););out geom;`;
    await mkdir(new URL('.', CACHE), { recursive: true });
    for (const server of OVERPASS) {
      try {
        console.log(`asking ${server}`);
        const res = await fetch(server, { method: 'POST', body: new URLSearchParams({ data: query }), headers: { 'User-Agent': 'every-train/0.1 (+https://github.com/simpleapples/every-train)' }, signal: AbortSignal.timeout(200_000) });
        const text = await res.text();
        // A timed-out query still answers, with what it got so far and a remark.
        const answer = res.ok ? (JSON.parse(text) as { elements?: unknown[]; remark?: string }) : undefined;
        if (answer?.elements?.length && !answer.remark) {
          await writeFile(CACHE, text);
          break;
        }
      } catch { /* the next server */ }
    }
    if (!existsSync(CACHE)) throw new Error('No Overpass server answered');
  }
  return (JSON.parse(await readFile(CACHE, 'utf8')) as { elements: Element[] }).elements;
}

const elements = await download();
const round = (p: LonLat): LonLat => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5];

// Track only: route relations also list platforms (ways) and stops (nodes).
const lines = elements
  .filter((e) => e.type === 'way' && e.geometry && e.tags?.railway === 'rail')
  .map((e) => simplify(e.geometry!.map((g) => [g.lon, g.lat] as LonLat), TOLERANCE_M).map(round));
const stops = elements.filter((e) => e.type === 'node' && e.tags?.name && e.lat !== undefined);

const stations: Record<string, { name: string; lat: number; lon: number }> = {};
for (const [tiploc, { name, osm }] of Object.entries(STATIONS)) {
  const found = stops.filter((s) => osm.test(s.tags!.name));
  if (!found.length) {
    console.warn(`no stop for ${tiploc} (${name})`);
    continue;
  }
  // A station's stop is where each direction's train stops: their middle.
  const lon = found.reduce((n, s) => n + s.lon!, 0) / found.length;
  const lat = found.reduce((n, s) => n + s.lat!, 0) / found.length;
  const spread = Math.max(...found.map((s) => meters([s.lon!, s.lat!], [lon, lat])));
  if (spread > 1000) throw new Error(`${tiploc}: the stops named like ${name} are ${Math.round(spread)} m apart; check STATIONS`);
  const [x, y] = round([lon, lat]);
  stations[tiploc] = { name, lat: y, lon: x };
}

await writeFile(OUT, `${JSON.stringify({ stations, lines })}\n`);
const points = lines.reduce((n, l) => n + l.length, 0);
console.log(`Wrote ${Object.keys(stations).length} stations and ${lines.length} lines (${points} points) to data/continent.json`);
