<div align="center">

<img src="public/logo.svg" width="96" height="96" alt="Every Train UK logo">

# Every Train UK

**Every train in Great Britain, moving on one map, in real time.**

National Rail from Network Rail's open data feeds, plus the Tube, Overground, Elizabeth line and DLR from TfL.<br>
Trains glide along the real track, each with its whole route, next stop, delay and speed.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A522.18-339933?logo=node.js&logoColor=white)](package.json)
[![Runtime dependencies](https://img.shields.io/badge/runtime%20dependencies-0-brightgreen)](package.json)
[![Docker](https://img.shields.io/badge/docker-compose%20up-2496ED?logo=docker&logoColor=white)](#-deploy-with-docker)

[Quick start](#-quick-start) · [Features](#-features) · [How it works](#-how-it-works) · [Deploy](#-deploy-with-docker) · [中文说明](README.zh-CN.md)

<br>

<img src="docs/screenshots/hero.jpg" alt="About 1,900 live trains across Great Britain, coloured by punctuality, each with an arrow showing its direction" width="100%">

<sub>A Sunday afternoon: about 1,450 trains on the map at once.</sub>

</div>

---

## ✨ Features

- 🚆 **Every train, live.** All National Rail passenger and freight trains reporting to Network Rail, plus 19 TfL lines: 11 Underground lines, 6 Overground lines, the Elizabeth line and the DLR.
- 🛤️ **On the real track, not straight lines.** Trains are animated along OpenStreetMap track geometry, routed with A\* over a rail graph of 25,000 edges. Each TfL line routes only on its own track.
- 🧭 **Direction and punctuality at a glance.** Every dot carries an arrow for its direction of travel. National Rail trains are coloured by lateness; TfL trains in their line colour.
- 🗺️ **The whole route, one click away.** Origin → destination, then every calling point with planned, actual and expected times, from Network Rail's daily timetable. The track the train has covered fades out behind it as it moves.
- 🚄 **What the train is.** Its class and name (Class 390 Pendolino, Class 800 Azuma), top speed, first class, catering and sleepers, read from the timetable.
- 👥 **How busy the Tube is.** Tube, Overground, DLR and Elizabeth line trains show their rolling stock and how full they usually are on that section at that time, from TfL's NUMBAT model. (TfL publishes no live train loading.)
- 🚦 **Line status built in.** TfL closures and delays are flagged on each line, so a quiet line explains itself (e.g. "Piccadilly: Planned Closure").
- 🔎 **Search and filter.** Find a train by headcode, line, operator or destination, or the way passengers know it: by a station and a time ("Paddington 14:00", for trains running now). The Layers menu shows any mix of networks, lines and operators, like "only the Central line and LNER".
- 📍 **Trains near you.** Share your location and see the nearest trains, where they are heading, and when they reach the next station. (Browsers only share a location with https:// sites.)
- ⚡ **Fast and light.** One Server-Sent Events stream with one-second deltas, gzip throughout, and batched track geometry. Trains survive server restarts.
- 📦 **Zero runtime dependencies.** Node runs the TypeScript sources directly. `docker compose up` and you're live.
- 📱 **Made for phones too.** Search at the top, a sheet that peeks with the essentials and swipes up for the rest, and a tap that asks which train you meant when several are close together.
- 🌙 **Light and dark**, following the system setting, map included.

## 📸 Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/train.jpg" alt="A CrossCountry train from Plymouth to Edinburgh, nearly there: its route drawn on the map and its calling points in the panel"><br><sub><b>Click a train</b> for its route, stops and times. Covered track fades behind it.</sub></td>
    <td width="50%"><img src="docs/screenshots/london.jpg" alt="Central London with Tube, Overground, Elizabeth line, DLR and National Rail trains"><br><sub><b>London</b>: Tube trains in line colours, National Rail by punctuality, headcodes when zoomed in.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/lines.jpg" alt="The Layers menu: networks, operators and TfL lines with how many trains each has on the map"><br><sub><b>Layers</b>: pick networks, operators and lines, and see today's closures and delays.</sub></td>
    <td width="50%" align="center"><img src="docs/screenshots/mobile.jpg" alt="A train on a phone: its route on the map, and its next stop, time and speed in the sheet below" width="56%"><br><sub><b>On a phone.</b> The sheet peeks with the essentials; swipe it up for every stop.</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/dark.jpg" alt="Every train in Great Britain on the dark map"><br><sub><b>Dark mode</b>, when the system is set to it.</sub></td>
  </tr>
</table>

## 🚀 Quick start

You need **Node.js 22.18 or newer**. Nothing to install: the app has no runtime dependencies.

```bash
git clone https://github.com/simpleapples/every-train.git
cd every-train
npm run demo
```

Open **http://localhost:3000**.

Demo mode needs no account. It **simulates** National Rail (about 200 trains on 28 services, sent through exactly the same pipeline as real data) and shows **real, live** TfL trains.

### 🔴 Live National Rail data

1. Register (free) at [Network Rail Open Data](https://publicdatafeeds.networkrail.co.uk). On the [My Feeds](https://publicdatafeeds.networkrail.co.uk/ntrod/myFeeds) page, subscribe to train movements (all TOCs), TD (all signalling areas), SCHEDULE, VSTP and All Reference Data. The service is limited to 1,000 users, first come first served.
2. Copy `.env.example` to `.env` and fill in `NROD_USERNAME` and `NROD_PASSWORD`.
3. Run:

   ```bash
   npm run live
   ```

On first start the server downloads, with the same account, the CORPUS location codes, SMART (which train describer steps make which TRUST reports) and today's full timetable (~140 MB, a few seconds) into `state/`. It refreshes the timetable every night. Within a minute or two hundreds of real trains are on the map, and it keeps filling as trains report.

## 🐳 Deploy with Docker

```bash
cp .env.example .env    # add NROD_USERNAME and NROD_PASSWORD
docker compose up -d --build
```

- Or run the published image, built for amd64 and arm64 from every push to `main`: `simpleapples/every-train:latest` on Docker Hub (also tagged with the short commit).
- Always runs live data, whatever `FEED` says in `.env`.
- Change the port with `HOST_PORT=8080 docker compose up -d`.
- The timetable, CORPUS, the trains on the map and what the server has learned (section run times, berth places) live in the `state` volume, so restarts and upgrades pick up where they left off.
- `docker stop` lets the server save its trains first. The container has a health check on `/api/status`.
- Behind an HTTPS reverse proxy (nginx, Caddy), don't buffer `/api/stream`: it's a long-lived Server-Sent Events connection. The server already sends `X-Accel-Buffering: no`.

## 🧠 How it works

```mermaid
flowchart LR
  TRUST["Network Rail TRUST<br/>train movements (STOMP)"] --> Store[TrainStore]
  SCHEDULE["Daily timetable<br/>(SCHEDULE extract)"] --> Timetable --> Store
  VSTP["Short-notice schedules<br/>(VSTP, STOMP)"] --> Timetable
  TD["Train describer<br/>berth steps (STOMP)"] --> Store
  TfLAPI["TfL Unified API<br/>arrivals + line status"] --> Tracker[TflTracker]
  NUMBAT[("TfL NUMBAT<br/>typical train loads")] --> Tracker
  OSM[("Rail graph from<br/>OpenStreetMap")] --> Paths["A* track paths"]
  Store --> Server["HTTP + SSE"]
  Tracker --> Server
  Paths --> Server
  Server -- "snapshot, then 1 s deltas" --> Browser["Browser<br/>MapLibre GL"]
```

- **No public feed gives GPS positions.** Network Rail's TRUST feed reports a train each time it passes a timing point: when, how late, which timing point is next, and how many minutes away. The server keeps one *segment* per train (from, to, departure time, running time). Once trains of the same kind have run a section a few times, its running time is halfway between the timetable's and what they usually take. TRUST cuts its times down to the minute, so a train is drawn from half a minute after its report's time. `/api/status` shows how far off these timings turned out over the last hour, under `stats.predictions`. The browser fetches the track between the two points and slides the train along it, so the server pushes changes, not positions.
- **The train describer places trains between reports.** Network Rail's TD feed reports each signal berth a train steps into, about every 40 seconds while it runs, but not where the berths are. Live mode keeps each step with the train on the map whose headcode it carries. It times both ends of each run to the second from SMART, Network Rail's table of which steps make which TRUST reports. From that it learns where along the section each step happens: the median over the trains that made it. Headcodes repeat around the country, so a step only counts if its TD area is tied by SMART to a place near the section (or the train is the only one with that headcode near it). The map then draws a train leaving at the describer's time for its report, to the second, and puts it back wherever a step it makes on the way is learned to be, then on at the same pace. In the browser a train put back slows down (never below a third of its pace) until the real one is level with it, and one put forward speeds up, catching up over about 40 seconds (about the time to its next step) rather than jumping back or ahead. `stats.berths` in `/api/status` scores this against the describer's own time for getting there (`predictions`), and how far off trains were drawn at each step they made on the way, against TRUST's reports alone (`atSteps`). `BERTH_FIX=off` draws from TRUST alone (still learning); `TD=off` leaves the feed alone.
- **Each train is matched to its schedule.** Live mode reads Network Rail's daily full timetable extract and keeps only today's ~25,000 schedules (about 15 MB in memory). A train is matched by the schedule id in its activation message; a train already running when the server starts is matched by headcode, place and planned time. Schedules made at short notice (engineering trains, extra freight) arrive on the VSTP feed and are merged in as they come, and kept across restarts.
- **TfL gives predictions, not positions.** For each train the Unified API says how many seconds it is from each upcoming station. The previous station comes from the line's station order. The speed comes from the gaps between predictions, and the position from how much of the section is left. DLR predictions carry no train numbers, so DLR trains are inferred from per-station predictions.
- **Underground predictions also say where the train is**, in words from the signalling: "At Oxford Circus", "Between Bond Street and Oxford Circus", "Left Bond Street". A train the text puts at the station it is due at next is drawn standing there, and one still approaching a station TfL has stopped predicting keeps running to it. When the text goes from "At" a station to having left it, the train is drawn from then. Each run from leaving one station to reaching the next is learned per section, and once a section has a few, it is timed by its usual run. The text only changes with each new prediction (about every 40 seconds, and up to a minute old), so this mostly fixes trains drawn leaving too early. `sources.tfl.locations` in `/api/status` scores how far trains were drawn from where the text later showed them arriving and leaving, and, in between, from where a train running the usual way between those times would have been (`positions`). `TFL_LOCATIONS=off` draws from predictions alone (still learning).
- **Track geometry is built from OpenStreetMap.** The national network comes from OpenFreeMap vector tiles, and TfL lines from OSM route relations, one graph per line. Junctions are rebuilt by joining line ends within 25 m.

<details>
<summary><b>Project layout</b></summary>

| Path | What it does |
|---|---|
| `src/server.ts` | Entry point: picks the feed (`demo` or `nrod`), wires everything up |
| `src/app.ts` | HTTP server: static files, `/api/trains`, `/api/train`, `/api/paths`, `/api/stream` (SSE) |
| `src/engine/trainStore.ts` | TRUST messages → where each train is (the core) |
| `src/engine/track.ts`, `paths.ts` | Rail graph, snapping and A* routing; cached track between two places |
| `src/engine/trainDetails.ts` | A selected train's stops, previous/next stop and route geometry |
| `src/schedule/` | Daily timetable: download, parse, match trains to schedules |
| `src/tfl/tflTracker.ts` | TfL arrivals → train positions, speeds and routes; line status |
| `src/tfl/location.ts` | The Underground's location text ("At Oxford Circus") → stations |
| `src/feeds/` | Live (NROD) and demo feeds, operator codes, portal downloads |
| `src/stomp/` | A small STOMP client with heart-beats and reconnect (no dependencies) |
| `public/` | The map page (MapLibre GL, vanilla JS) |
| `scripts/` | Rebuild the data in `data/` (stations, track, TfL lines) |

</details>

<details>
<summary><b>Rebuilding the map data</b></summary>

The built data is committed in `data/`. To rebuild it (needs `npm install` for the build tools):

```bash
npm run data:stations   # NaPTAN stations → data/stations.json
npm run data:continent  # Eurostar's track and stations beyond the Channel Tunnel (OSM) → data/continent.json
npm run data:track      # OSM rail graph from OpenFreeMap tiles, with the above → data/track.json.gz
npm run data:tfl        # TfL lines, stations and per-line track → data/tfl*.json*
npm run data:tfl-loads  # typical TfL train loads (NUMBAT) → data/tfl-loads.json.gz
npm run data:timing-points  # junctions, yards and signals (BPLAN, OSM) → data/timing-points.json
npm run data:audit      # check positions against the timetable and the track
```

</details>

## ⚠️ Limitations

- **Positions are estimates**, interpolated along the track between reports and, in live mode, the berth steps trains make. They are not GPS. TfL's are coarser: its predictions and location text are often most of a minute old.
- **TRUST only reports at timing points**, which can be several kilometres apart. Junctions, yards and signals are placed from Network Rail's planning data (BPLAN, last published in 2024), whose grid references are often placeholders: each is checked against its neighbours and the timetable, and the rest are placed on the track between neighbours, or at a place of that name in OpenStreetMap. 99% of timetabled stops have a position; the rest, mostly sidings, are marked in the stop list and the route stops short of them. `npm run data:audit` reports what is left. Metro lines are not on the rail map, so their routes are straight between stops.
- **Nothing reports trains outside Great Britain.** Eurostar is drawn on to Paris, Brussels and Amsterdam (and from them until it reaches the tunnel) by its timetable, as late as when it was last reported, and marked as such.
- **Speeds are section averages**: estimated from the timetable or TfL predictions, and measured between reports. They are not instantaneous.
- **TfL crowding is typical, not live.** It comes from TfL's NUMBAT model of an average day, per section and quarter hour.
- **OpenRailwayMap's public tiles** are fine for a prototype. A busy public site should host its own.

## 🛣️ Roadmap

- [x] VSTP feed, for same-day extra trains
- [x] TD (Train Describer) for signal-berth precision: berth places are learned and draw trains (`stats.berths`)
- [ ] Darwin, for predicted delays, platforms and cancellations
- [ ] Only send trains in the viewport
- [ ] Replay a day

Ideas and pull requests are very welcome.

## 🤝 Contributing

```bash
npm install     # dev tools: TypeScript and Vitest
npm test        # 80+ tests
npm run typecheck
```

Please keep the zero-runtime-dependency spirit, and make sure tests and the type check pass.

## 📜 Data and licences

The code is [MIT](LICENSE). The data it uses comes with its own terms, and the app shows the required attributions in the map's ⓘ:

| Data | Source | Licence / attribution |
|---|---|---|
| Train movements, timetable, CORPUS | [Network Rail Open Data](https://publicdatafeeds.networkrail.co.uk) | Network Rail data feeds licence: *"Contains information of Network Rail Infrastructure Limited licensed under the Network Rail data feeds licence."* No Network Rail, National Rail or train company logos; operators are shown as text badges. |
| Tube, Overground, Elizabeth line, DLR | [TfL Unified API](https://api-portal.tfl.gov.uk) | *Powered by TfL Open Data.* Contains OS data © Crown copyright and database rights. |
| Typical train loads (`data/tfl-loads.json.gz`) | [TfL NUMBAT](https://crowding.data.tfl.gov.uk) | *Powered by TfL Open Data.* |
| Junction, yard and signal positions (`data/timing-points.json`) | Network Rail BPLAN geography, via the [Open Rail Data wiki](https://wiki.openraildata.com/index.php/BPLAN_Geography_Data); depots and metro stops from OpenStreetMap | *Contains information of Network Rail Infrastructure Limited.* © OpenStreetMap contributors, [ODbL](https://opendatacommons.org/licenses/odbl/). |
| Station locations (`data/stations.json`) | NaPTAN, Department for Transport | Open Government Licence v3.0 |
| Eurostar's track and stations on the Continent (`data/continent.json`) | © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, via Overpass | [ODbL](https://opendatacommons.org/licenses/odbl/) |
| Track geometry (`data/track.json.gz`, `data/tfl-track.json.gz`) | © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, via [OpenFreeMap](https://openfreemap.org) / OpenMapTiles and Overpass | [ODbL](https://opendatacommons.org/licenses/odbl/) |
| Basemap and rail overlay | [OpenFreeMap](https://openfreemap.org), [OpenRailwayMap](https://www.openrailwaymap.org) | © OpenMapTiles © OpenStreetMap contributors; CC-BY-SA |

> **Not affiliated with** Network Rail, National Rail, Transport for London or any train operator.

## 🙏 Acknowledgements

[Network Rail Open Data](https://publicdatafeeds.networkrail.co.uk) and the [Open Rail Data](https://wiki.openraildata.com) community wiki, [TfL Open Data](https://tfl.gov.uk/info-for/open-data-users/), [OpenStreetMap](https://www.openstreetmap.org) contributors, [OpenFreeMap](https://openfreemap.org), [OpenRailwayMap](https://www.openrailwaymap.org) and [MapLibre](https://maplibre.org).

<div align="center"><sub>If you like it, a ⭐ helps others find it.</sub></div>
