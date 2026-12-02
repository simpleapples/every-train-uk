<div align="center">

<img src="public/logo.svg" width="96" height="96" alt="Every Train UK logo">

# Every Train UK

**大不列颠所有火车，实时跑在同一张地图上。**

国铁数据来自 Network Rail 开放数据，伦敦地铁、Overground、Elizabeth line 和 DLR 来自 TfL。<br>
每列车都沿着真实轨道移动，点开就能看到整条路线、下一站、晚点和速度。

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A522.18-339933?logo=node.js&logoColor=white)](package.json)
[![Runtime dependencies](https://img.shields.io/badge/runtime%20dependencies-0-brightgreen)](package.json)
[![Docker](https://img.shields.io/badge/docker-compose%20up-2496ED?logo=docker&logoColor=white)](#-docker-部署)

[快速开始](#-快速开始) · [功能](#-功能) · [原理](#-原理) · [部署](#-docker-部署) · [English](README.md)

<br>

<img src="docs/screenshots/hero.jpg" alt="全英国约 1900 列实时列车，按准点着色，每列车带方向箭头" width="100%">

<sub>一个周日下午：地图上同时有约 1450 列车。</sub>

</div>

---

## ✨ 功能

- 🚆 **所有列车，实时。** 向 Network Rail 报告位置的所有国铁客运和货运列车，加上 TfL 的 19 条线：11 条地铁线、6 条 Overground 线、Elizabeth line 和 DLR。
- 🛤️ **沿真实轨道走，不是直线。** 列车沿 OpenStreetMap 的轨道几何移动，用 A\* 在 2.5 万条边的铁路图上找路线。每条 TfL 线只在自己的轨道上走。
- 🧭 **方向和准点一眼看清。** 每个圆点里有一个箭头指向行驶方向。国铁按晚点着色，TfL 用线路颜色。
- 🗺️ **点一下就有整条路线。** 起点 → 终点，以及每个停靠站的计划、实际和预计时间，来自 Network Rail 的每日时刻表。列车走过的轨道会在它身后变浅。
- 🚄 **这是什么车。** 车型和名字（Class 390 Pendolino、Class 800 Azuma）、最高速度、有没有一等座、餐饮和卧铺，都从时刻表里读出来。
- 👥 **地铁有多挤。** 地铁、Overground、DLR 和 Elizabeth line 的列车会显示车型，以及这个区间在这个时段通常有多满，来自 TfL 的 NUMBAT 模型（TfL 没有公开实时的列车载客数据）。
- 🚦 **内置线路状态。** TfL 的停运和延误会标在对应线路上，地图上某条线没车时能看到原因（比如 "Piccadilly：计划停运"）。
- 🔎 **搜索和筛选。** 按车次号、线路、运营公司或目的地找车，也可以像乘客那样按车站和时间找（"Paddington 14:00"，查的是正在运行的列车）。在 Layers 菜单里，网络、线路、运营公司可以任意组合显示，比如"只看 Central line 和 LNER"。
- 📍 **附近的列车。** 共享位置后，列出离你最近的列车、开往哪里、多久到下一站。（浏览器只对 https:// 网站提供位置。）
- ⚡ **快而轻。** 一条 Server-Sent Events 推送流，每秒推增量；全程 gzip；轨道几何批量取。服务器重启后列车还在。
- 📦 **零运行时依赖。** Node 直接运行 TypeScript 源码。`docker compose up` 就能上线。
- 📱 **为手机设计。** 搜索在顶部；底部面板先露出最关键的信息，上滑看全部；几列车挤在一起时，点一下会问你要哪一列。
- 🌙 **浅色和深色**，跟随系统设置，地图也一起切换。

## 📸 截图

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/train.jpg" alt="一列从普利茅斯开往爱丁堡、快到终点的 CrossCountry 列车：地图上画出路线，面板列出停靠站"><br><sub><b>点一列车</b>，看它的路线、停靠站和时间。走过的轨道在身后变浅。</sub></td>
    <td width="50%"><img src="docs/screenshots/london.jpg" alt="伦敦市中心的地铁、Overground、Elizabeth line、DLR 和国铁列车"><br><sub><b>伦敦</b>：地铁按线路颜色，国铁按准点，放大后显示车次号。</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/lines.jpg" alt="Layers 菜单：网络、运营公司和 TfL 线路，以及各自在地图上的列车数"><br><sub><b>Layers</b>：选择网络、运营公司和线路，查看今天的停运和延误。</sub></td>
    <td width="50%" align="center"><img src="docs/screenshots/mobile.jpg" alt="手机上的一列车：地图上画出路线，下方面板显示下一站、时间和速度" width="56%"><br><sub><b>手机上。</b>面板先露出关键信息，上滑看全部停靠站。</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/dark.jpg" alt="深色地图上的全英国列车"><br><sub><b>深色模式</b>，跟随系统设置。</sub></td>
  </tr>
</table>

## 🚀 快速开始

需要 **Node.js 22.18 或更新版本**。不用装任何东西，运行时没有依赖。

```bash
git clone https://github.com/simpleapples/every-train.git
cd every-train
npm run demo
```

打开 **http://localhost:3000**。

Demo 模式不需要账号。国铁是**模拟**的（28 个班次、约 200 列车，走和真实数据完全一样的处理流程），TfL 列车是**真实**的实时数据。

### 🔴 接入真实国铁数据

1. 在 [Network Rail Open Data](https://publicdatafeeds.networkrail.co.uk) 免费注册。在 [My Feeds](https://publicdatafeeds.networkrail.co.uk/ntrod/myFeeds) 页面订阅列车运行（全部运营公司）、TD（全部信号区域）、SCHEDULE、VSTP 和 All Reference Data。名额上限 1000 人，先到先得。
2. 复制 `.env.example` 为 `.env`，填入 `NROD_USERNAME` 和 `NROD_PASSWORD`。
3. 运行：

   ```bash
   npm run live
   ```

第一次启动时，服务器会用同一个账号把 CORPUS 位置代码、SMART（哪些 TD 信号区段变化对应哪些 TRUST 报告）和当天的完整时刻表（约 140 MB，几秒钟）下载到 `state/`，之后每晚自动更新时刻表。一两分钟后地图上就有几百列真实列车，并随着列车报告位置越来越多。

## 🐳 Docker 部署

```bash
cp .env.example .env    # 填入 NROD_USERNAME 和 NROD_PASSWORD
docker compose up -d --build
```

- 也可以直接用发布好的镜像：每次推送到 `main` 都会构建 amd64 和 arm64 版本，发布为 Docker Hub 上的 `simpleapples/every-train:latest`（另有短提交号标签）。
- 固定用实时数据，不管 `.env` 里的 `FEED` 是什么。
- 换端口：`HOST_PORT=8080 docker compose up -d`。
- 时刻表、CORPUS、地图上的列车和服务器学到的东西（区间运行时间、信号区段位置）存在 `state` volume 里，重启和升级后接着用。
- `docker stop` 时服务器会先保存列车再退出。容器有健康检查（`/api/status`）。
- 前面加 HTTPS 反向代理（nginx、Caddy）时，不要缓冲 `/api/stream`：它是 Server-Sent Events 长连接。服务器已经发送了 `X-Accel-Buffering: no`。

**为什么没用 Redis：** 数据都在内存里，对实时数据这是对的：快，总量也小（列车几 MB，当天时刻表约 15 MB）。重启丢数据的问题用定时存快照到 volume 解决了。等以后要跑多个网页实例、或者把接收数据和网页服务拆开时，再加 Redis 合适。

## 🧠 原理

```mermaid
flowchart LR
  TRUST["Network Rail TRUST<br/>列车运行报告 (STOMP)"] --> Store[TrainStore]
  SCHEDULE["每日时刻表<br/>(SCHEDULE 全量)"] --> Timetable --> Store
  VSTP["临时时刻表<br/>(VSTP, STOMP)"] --> Timetable
  TD["列车描述器 TD<br/>信号区段变化 (STOMP)"] --> Store
  TfLAPI["TfL Unified API<br/>到站预测 + 线路状态"] --> Tracker[TflTracker]
  NUMBAT[("TfL NUMBAT<br/>典型载客量")] --> Tracker
  OSM[("OpenStreetMap<br/>铁路图")] --> Paths["A* 轨道路径"]
  Store --> Server["HTTP + SSE"]
  Tracker --> Server
  Paths --> Server
  Server -- "快照，然后每秒增量" --> Browser["浏览器<br/>MapLibre GL"]
```

- **没有任何公开数据提供 GPS 位置。** Network Rail 的 TRUST 数据在列车经过计时点时发一条报告：什么时候、晚了多少、下一个计时点是哪、还要几分钟。服务器给每列车保存一个"区间"（从哪、到哪、出发时间、运行时间）。同类列车跑过某个区间几次之后，这个区间的运行时间取时刻表时间和它们通常用时的中间值。TRUST 的时间都是向下取整到分钟，所以列车从报告时间之后半分钟开始画。`/api/status` 的 `stats.predictions` 显示最近一小时里这些时间实际偏差多少。浏览器取两点之间的轨道，让列车沿轨道滑过去。所以服务器只推送变化，不推送位置。
- **TD 信号区段在两次报告之间给列车定位。** Network Rail 的 TD 数据在列车进入每个信号区段时发一条消息，运行中大约每 40 秒一次，但不告诉你区段在哪。Live 模式把每条消息按车次号交给地图上对应的那列车，用 SMART（Network Rail 的对照表：哪些区段变化对应哪些 TRUST 报告）把每段运行两端的时间精确到秒，再算出每个区段变化在这段路上的位置，取走过它的各趟车的中位数。车次号在全国会重复，所以只有当 SMART 把这条消息所在的 TD 区域对应到这段路附近的地点时，才会采用（同一车次号有几列车时，交给附近那一列）。地图据此画车：出发时刻用 TD 精确到秒；途中每过一个已学到位置的区段变化，就把车放回那个位置，再按原来的节奏往前走。浏览器里，被往回修正的车会放慢（最慢按原速的三成往前挪，不停也不倒退）等真车追上，被往前修正的车会加速追上去，大约 40 秒（差不多是到下一个区段变化的时间）追平，不会跳来跳去。`/api/status` 的 `stats.berths` 用 TD 自己的到达时间给画法打分（`predictions`），并统计列车途中每过一个区段变化时画得差多远，和只用 TRUST 报告的画法对比（`atSteps`）。`BERTH_FIX=off` 改回只用 TRUST 画车（仍然学习）；`TD=off` 可以不订阅这个数据流。
- **每列车对上它的时刻表。** Live 模式读取 Network Rail 每日完整时刻表，只保留今天运行的约 2.5 万个班次（内存约 15 MB）。用激活消息里的班次编号对；服务器启动前就在跑的车，用"车次号 + 地点 + 计划时间"来对。临时制定的班次（工程车、加开的货运车）从 VSTP 数据流实时并入，重启后也会保留。
- **TfL 给的是预测，不是位置。** Unified API 告诉我们每列车到后面各站还要几秒。上一站按线路站序推出，速度从各站预测的时间差算出，位置看区间还剩多少。DLR 预测没有车号，所以从各站的预测反推出列车。
- **地铁的预测里还附带一句位置文字**，来自信号系统，比如 "At Oxford Circus"、"Between Bond Street and Oxford Circus"、"Left Bond Street"。文字说车已经停在它下一站的站台上，就画在站上；TfL 已经不再预测、但车还没到的那一站，车继续开向它；文字从"在某站"变成"已离开"时，就从那一刻起画车离站。每段从离开一站到到达下一站的实际用时按区间学习，一个区间学到几趟之后，就按它通常的用时来画。文字只随新预测更新（大约 40 秒一次，而且可能已经是近一分钟前的），所以主要修正的是车画得离站太早。`/api/status` 的 `sources.tfl.locations` 给出画出的位置和文字随后显示的位置差多远：到站和离站时直接对比；区间中途则对比的是按通常的走法、在观测到的离站和到站时刻之间行驶时应在的位置（`positions`）。`TFL_LOCATIONS=off` 改回只用预测画车（仍然学习）。
- **轨道几何来自 OpenStreetMap。** 全国路网来自 OpenFreeMap 矢量瓦片，TfL 线路来自 OSM 路线关系，每条线一张图。道岔连接按"线头 25 米内有其他线就连上"重建。

<details>
<summary><b>目录结构</b></summary>

| 路径 | 作用 |
|---|---|
| `src/server.ts` | 入口：选择数据源（`demo` 或 `nrod`），把各部分接起来 |
| `src/app.ts` | HTTP：静态文件、`/api/trains`、`/api/train`、`/api/paths`、`/api/stream`（SSE） |
| `src/engine/trainStore.ts` | TRUST 消息 → 每列车在哪（核心） |
| `src/engine/track.ts`、`paths.ts` | 铁路图、吸附和 A* 寻路；两点之间轨道的缓存 |
| `src/engine/trainDetails.ts` | 选中列车的停靠站、上一站 / 下一站、路线几何 |
| `src/schedule/` | 每日时刻表：下载、解析、把列车对上班次 |
| `src/tfl/tflTracker.ts` | TfL 到站预测 → 列车位置、速度和路线；线路状态 |
| `src/tfl/location.ts` | 地铁的位置文字（"At Oxford Circus"）→ 车站 |
| `src/feeds/` | 实时（NROD）和模拟数据源、运营公司代码、门户文件下载 |
| `src/stomp/` | 小巧的 STOMP 客户端，带心跳和重连（无依赖） |
| `public/` | 地图页面（MapLibre GL，原生 JS） |
| `scripts/` | 重建 `data/` 里的数据（车站、轨道、TfL 线路） |

</details>

<details>
<summary><b>重建地图数据</b></summary>

构建好的数据已经提交在 `data/` 里。要重建（需要先 `npm install` 安装构建工具）：

```bash
npm run data:stations   # NaPTAN 车站 → data/stations.json
npm run data:track      # 从 OpenFreeMap 瓦片提取 OSM 铁路图 → data/track.json.gz
npm run data:tfl        # TfL 线路、车站和每条线的轨道 → data/tfl*.json*
npm run data:tfl-loads  # TfL 列车典型载客量（NUMBAT） → data/tfl-loads.json.gz
npm run data:timing-points  # 道岔、车场和信号机的位置（BPLAN、OSM） → data/timing-points.json
npm run data:audit      # 用时刻表和轨道核对位置
```

</details>

## ⚠️ 已知限制

- **位置是估算的**：沿轨道在两次报告之间（live 模式下还有列车经过的信号区段之间）插值，不是 GPS。TfL 的更粗一些：它的预测和位置文字常常已经是近一分钟前的。
- **TRUST 只在计时点报告**，计时点之间可能隔好几公里。道岔、车场和信号机的位置来自 Network Rail 的规划数据（BPLAN，最后一版发布于 2024 年），其中的坐标很多是占位值：每个坐标都用相邻地点和时刻表核对，其余的放到相邻地点之间的轨道上，或者用 OpenStreetMap 里同名的地点。时刻表里 99% 的停靠点有位置；剩下的主要是侧线，在停靠站列表里有标记，路线会画到它们之前为止。`npm run data:audit` 可以查看剩下的问题。地铁线路不在铁路图里，所以它们的路线是站与站之间的直线。
- **速度是区间平均值**：估算值来自时刻表或 TfL 预测，实测值来自两次报告之间，不是瞬时速度。
- **TfL 的拥挤程度是典型值，不是实时的。** 来自 TfL 的 NUMBAT 模型，按区间和每 15 分钟统计的平均日。
- **OpenRailwayMap 的公共瓦片**只适合原型，访问量大的公开网站应该自建。

## 🛣️ 路线图

- [x] 接入 VSTP，覆盖当天临时加开的车
- [x] 接入 TD（Train Describer），做到信号区段级精度：学习区段位置并用来画车（`stats.berths`）
- [ ] 接入 Darwin：预测晚点、站台和取消
- [ ] 只推送视野内的列车
- [ ] 回放某一天

欢迎提想法和 PR。

## 🤝 参与贡献

```bash
npm install     # 开发工具：TypeScript 和 Vitest
npm test        # 80 多个测试
npm run typecheck
```

请保持零运行时依赖，并确保测试和类型检查通过。

## 📜 数据与许可

代码使用 [MIT](LICENSE) 许可。用到的数据有各自的条款，应用在地图的 ⓘ 里显示了要求的署名：

| 数据 | 来源 | 许可 / 署名 |
|---|---|---|
| 列车运行、时刻表、CORPUS | [Network Rail Open Data](https://publicdatafeeds.networkrail.co.uk) | Network Rail 数据许可：*"Contains information of Network Rail Infrastructure Limited licensed under the Network Rail data feeds licence."* 不使用 Network Rail、National Rail 和各火车公司的 logo，运营公司用文字小标表示。 |
| 地铁、Overground、Elizabeth line、DLR | [TfL Unified API](https://api-portal.tfl.gov.uk) | *Powered by TfL Open Data.* 含 OS 数据 © Crown copyright and database rights。 |
| 列车典型载客量（`data/tfl-loads.json.gz`） | [TfL NUMBAT](https://crowding.data.tfl.gov.uk) | *Powered by TfL Open Data.* |
| 道岔、车场和信号机的位置（`data/timing-points.json`） | Network Rail BPLAN 地理数据，来自 [Open Rail Data wiki](https://wiki.openraildata.com/index.php/BPLAN_Geography_Data)；车辆段和地铁站来自 OpenStreetMap | *Contains information of Network Rail Infrastructure Limited.* © OpenStreetMap 贡献者，[ODbL](https://opendatacommons.org/licenses/odbl/)。 |
| 车站坐标（`data/stations.json`） | NaPTAN（英国交通部） | Open Government Licence v3.0 |
| 轨道几何（`data/track.json.gz`、`data/tfl-track.json.gz`） | © [OpenStreetMap](https://www.openstreetmap.org/copyright) 贡献者，经 [OpenFreeMap](https://openfreemap.org) / OpenMapTiles 和 Overpass | [ODbL](https://opendatacommons.org/licenses/odbl/) |
| 底图和铁路图层 | [OpenFreeMap](https://openfreemap.org)、[OpenRailwayMap](https://www.openrailwaymap.org) | © OpenMapTiles © OpenStreetMap 贡献者；CC-BY-SA |

> 本项目与 Network Rail、National Rail、伦敦交通局（TfL）及任何火车运营公司**无关联**。

## 🙏 致谢

[Network Rail Open Data](https://publicdatafeeds.networkrail.co.uk) 和 [Open Rail Data](https://wiki.openraildata.com) 社区 wiki、[TfL Open Data](https://tfl.gov.uk/info-for/open-data-users/)、[OpenStreetMap](https://www.openstreetmap.org) 贡献者、[OpenFreeMap](https://openfreemap.org)、[OpenRailwayMap](https://www.openrailwaymap.org) 和 [MapLibre](https://maplibre.org)。

<div align="center"><sub>如果觉得有意思，点个 ⭐ 能让更多人看到它。</sub></div>
