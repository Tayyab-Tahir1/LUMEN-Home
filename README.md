<div align="center">

<img src="docs/assets/banner@2x.png" alt="Lumen Home: a front-view house with solar on the roof feeding the home, the wall battery and the car through the Lumen hub, while the grid is idle" width="100%">

<br>

[![TypeScript 6](https://img.shields.io/badge/TypeScript-6.0-3178c6?style=flat-square&logo=typescript&logoColor=white)](config/tsconfig.base.json)
[![Node ≥ 22.12](https://img.shields.io/badge/Node-%E2%89%A5_22.12-339933?style=flat-square&logo=nodedotjs&logoColor=white)](package.json)
[![React 19](https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white)](src/web/)
[![Vite 8](https://img.shields.io/badge/Vite-8-646cff?style=flat-square&logo=vite&logoColor=white)](config/vite.config.ts)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white)](src/web/app/brand/tokens.css)
[![WebSocket](https://img.shields.io/badge/ws-4_Hz_hub-1d1a17?style=flat-square)](src/server/hub.ts)
<br>
[![Tests](https://img.shields.io/badge/tests-683-2fa84f?style=flat-square&logo=vitest&logoColor=white)](tests/)
[![Playwright](https://img.shields.io/badge/e2e-Playwright-2ead33?style=flat-square&logo=playwright&logoColor=white)](tests/e2e/)
[![License](https://img.shields.io/badge/license-Apache--2.0-7c8797?style=flat-square)](LICENSE)

</div>

## Watch it

<a href="https://github.com/Tayyab-Tahir1/LUMEN-Home/releases/tag/video-2026-09">
  <img src="docs/assets/video/lumen-home-preview.gif" alt="Lumen Home in motion: morning sun and power flows, a hover card on the solar array, snow piling on the roof, a daytime grid outage in island mode, and the phone app" width="100%">
</a>

**[Full walkthrough, 4 min (MP4)](https://github.com/Tayyab-Tahir1/LUMEN-Home/releases/download/video-2026-09/lumen-home-walkthrough.mp4)** ·
**[Short cut, 74 s (MP4)](https://github.com/Tayyab-Tahir1/LUMEN-Home/releases/download/video-2026-09/lumen-home-short.mp4)** ·
[Release page](https://github.com/Tayyab-Tahir1/LUMEN-Home/releases/tag/video-2026-09)

The walkthrough is 1920 × 1080 with captions and no audio. It follows a day in Tallinn: live flows, hover cards,
the 24 h forecast, rain and snow, every page, a storm with Storm Guard and a grid outage, Ask Lumen, and the phone app.

## What it is

Lumen Home is a household energy system for a home with solar panels, a wall battery and an electric car. A physics
engine models the house minute by minute, plans the battery and the car 36 hours ahead, and streams the result
over a WebSocket to a desktop dashboard, a phone app and an operator console.

**Contents:** [Watch it](#watch-it) · [Features](#features) · [Architecture](#architecture) · [The engine](#the-engine) ·
[Run it](#run-it) · [Scenario console](#scenario-console) · [Development](#development) · [Licence](#licence)

## Features

### Live power flows, the weather sky and hover cards

The dashboard's hero is an isometric house. Every flow is drawn along its cable in the colour of its **source**
(solar amber, battery green, car blue, grid graphite) and moves at a speed that follows its kW, from the
snapshot the server sends four times a second. The sky follows the sun's real elevation for the city and the
chosen weather: sun, cumulus, rain, snow on the roof and garden. Hovering a part opens a card with its numbers;
clicking opens its drawer.

<img src="docs/assets/screens/desktop-home-day-1920x1080.png" alt="Desktop home at 12:30 in Tallinn, 1920 × 1080: solar at 6.0 kW charging the car and running the house" width="100%">

<table>
<tr>
<td width="33%"><img src="docs/assets/screens/desktop-hover-battery-1440x900.png" alt="Hover card over the wall battery: 46 %, idle, reserve 20 %"></td>
<td width="33%"><img src="docs/assets/screens/desktop-rain-1440x900.png" alt="The same house under rain: grey sky and 1.9 kW of solar"></td>
<td width="33%"><img src="docs/assets/screens/desktop-snow-1440x900.png" alt="Peak-winter day at minus 7 °C with snow on the roof, the panels, the ledges and the garden"></td>
</tr>
<tr>
<td align="center"><sub>Hover card on the battery (in-app HTML, follows the pointer).</sub></td>
<td align="center"><sub>Rain: the sky, the solar and the forecast drop.</sub></td>
<td align="center"><sub>Peak winter, −7 °C: snow on the panels, 0.0 kW of solar.</sub></td>
</tr>
</table>

Events open a notice in the hero's corner. After six seconds it folds into a pill, and a click opens it again.

<table>
<tr>
<td width="50%"><img src="docs/assets/screens/desktop-notice-open.png" alt="Hero notice open: Right now, solar is charging the car and running the house"></td>
<td width="50%"><img src="docs/assets/screens/desktop-notice-pill.png" alt="The same notice folded into its Right now pill"></td>
</tr>
</table>

### The 24 h forecast

Under the house, the next 24 hours: solar and home-use forecasts with their P10–P90 range, the measured values
so far, the import price, cheap and peak hours, and the plan's battery and car blocks. Every mark has a legend
entry below the chart.

<img src="docs/assets/screens/desktop-forecast-24h.png" alt="Next 24 hours chart with solar forecast, home use, price and plan blocks, and the full legend below" width="100%">

### The AI plan

The Plan page is the optimiser's board: forecast bands, battery and car schedules, and the state of charge they
lead to over 36 hours. The strategy picker switches between Smart, Self-consumption and Backup. Each automated
move lands in the decision feed with the number that triggered it and what it saved, in euros.

<img src="docs/assets/screens/desktop-plan-1440x900.png" alt="Plan page with the 36 h plan board" width="100%">

### Bill and history

The month-to-date bill, the projected month with its range, the same month without Lumen, and 12 months of
history built from the city's weather and tariff.

<img src="docs/assets/screens/desktop-bill-1440x900.png" alt="Bill page with the projected month, the comparison without Lumen and 12 months of history" width="100%">

### Blackout island mode and autonomy

When the grid drops, the house islands. The dashboard keeps the real day sky and marks the outage with the red
**Island mode** pill, a **Grid down** badge, a dashed service wire and an **On backup** tag. Lumen computes how
long the house lasts three ways (as it is, with smart load shedding, and with the car as a second battery) and
sheds comfort loads to reach sunrise or the announced restore time. The Backup page shows the autonomy bars, the
shedding levels, load tiers, Storm Guard and the outage history.

<table>
<tr>
<td width="50%"><img src="docs/assets/screens/desktop-island-day-1440x900.png" alt="Island mode at midday: red Island mode pill, Grid down badge, dashed grid wire and On backup tag under a clear sky"></td>
<td width="50%"><img src="docs/assets/screens/desktop-backup-1440x900.png" alt="Backup page with autonomy bars, shedding levels and Storm Guard"></td>
</tr>
<tr>
<td align="center"><sub>A daytime outage: solar charges the battery while the grid is down.</sub></td>
<td align="center"><sub>Backup: three autonomy numbers, shedding levels, load tiers.</sub></td>
</tr>
</table>

### Ask Lumen

A chat drawer that answers from the live state of the house. With an OpenAI key it uses tool calls. Without one,
or when the API fails, deterministic offline answers cover battery runtime, the plan, the bill and outages.
Proposed actions (reserve, strategy, EV charging) only apply after a tap on confirm.

<img src="docs/assets/screens/desktop-ask-1440x900.png" alt="Ask Lumen drawer answering how long the battery lasts and why the car is charging" width="100%">

### The phone app

`/m` is an installable PWA with five tabs: Home, Energy, Bill, Backup and Ask. The Home tab draws a front-view
house: the grid pole's service drop, the wall battery with its level, the Lumen hub, a heat pump and the car at
its wallbox. Every cable runs part → hub → part in the source colour. Tapping a value chip opens that part's
bottom sheet.

<table>
<tr>
<td width="25%"><img src="docs/assets/screens/mobile-home-day.png" alt="Phone Home tab by day"></td>
<td width="25%"><img src="docs/assets/screens/mobile-snow.png" alt="Phone Home tab in snow"></td>
<td width="25%"><img src="docs/assets/screens/mobile-island-day.png" alt="Phone Home tab during a daytime outage with Grid down and On backup"></td>
<td width="25%"><img src="docs/assets/screens/mobile-sheet-battery.png" alt="Phone battery sheet open"></td>
</tr>
<tr>
<td align="center"><sub>Home, by day</sub></td>
<td align="center"><sub>Snow, peak winter</sub></td>
<td align="center"><sub>Daytime outage</sub></td>
<td align="center"><sub>Battery sheet</sub></td>
</tr>
<tr>
<td width="25%"><img src="docs/assets/screens/mobile-energy.png" alt="Phone Energy tab"></td>
<td width="25%"><img src="docs/assets/screens/mobile-backup.png" alt="Phone Backup tab"></td>
<td colspan="2" valign="top"><sub>Energy: 30 days or 12 months of supply by source.<br>Backup: autonomy with each shedding level, the load tiers and the outage history.<br><br>Captured at 393 × 852, 3×, as an iPhone with touch.</sub></td>
</tr>
<tr>
<td align="center"><sub>Energy</sub></td>
<td align="center"><sub>Backup</sub></td>
<td colspan="2"></td>
</tr>
</table>

## Architecture

<img src="docs/assets/diagrams/architecture-readme.png" alt="Lumen Home architecture: the simulation engine, the WebSocket hub and the four web clients" width="100%">

How one tick flows:

- **Wall clock.** The hub calls `sim.tick()` every 250 ms ([`hub.ts`](src/server/hub.ts)). The engine advances
  house time by wall time × speed (1× to 3600×), cut into substeps of at most 60 s ([`engine.ts`](src/sim/engine.ts)).
- **One substep** ([`step.ts`](src/sim/step.ts)): weather and price truth → scheduled events (outages, storms,
  EV trips) → re-plan if due → Lumen's dispatch → the without-Lumen baseline → the energy ledger → invariant checks.
  Every path, including the optimiser and the island forward runs, goes through the one dispatch function in
  [`flows.ts`](src/sim/flows.ts).
- **Re-plan.** Every 15 minutes of house time, on any event, or when the battery drifts more than 5 % of its
  capacity from the plan. The same pass refreshes the P10–P90 forecast and the three autonomy numbers.
- **Broadcast.** Each tick the hub sends the full snapshot (`snap`) to every client, so about 4 Hz. Slow state
  (plan, forecast, bill, decisions, history, chat) goes out only when it changed, and each section at most every
  500 ms.
- **Role-gated commands.** Each client says `hello` with a role: `desktop`, `mobile` or `console`. Scenario,
  clock, outage, storm, price-spike, reset and story commands are console-only (`CONSOLE_ONLY` in
  [`contract.ts`](src/shared/contract.ts)); from any other role the hub answers `forbidden`. Household settings
  (strategy, reserve, EV, appliances) work from every screen.
- **Story mode.** [`story.ts`](src/server/story.ts) runs a scripted list of commands through the same path as the
  console, paced in wall-clock seconds so a story takes the same time at any speed, and broadcasts each caption.
- **Ask Lumen.** [`chat.ts`](src/server/chat.ts) sends a compact JSON context of the home to OpenAI with a
  whitelist of tools. With no key, or on any API error, it answers offline from the same context. Proposals wait
  for a confirm tap before they reach the engine.
- **One contract.** [`src/shared/contract.ts`](src/shared/contract.ts) defines every wire message and is imported
  by the server and all four clients.

## The engine

`src/sim` is pure TypeScript with no DOM or Node APIs, so the same code runs in the server and in the tests.

| Model | What it does | Data |
|---|---|---|
| Sun and PV | Sun position, clear-sky plane-of-array irradiance, 5-minute clearness per weather, snow on panels | Monthly yield calibrated to **PVGIS v5.3** per city, 14 % system loss |
| Heat pump and loads | Single-zone RC thermal model of the house, COP by outdoor temperature, per-appliance demand with tiers (critical / essential / comfort) | City climate presets |
| Tariffs | Import and export prices with VAT and network fees, published-until horizons | **Nord Pool** day-ahead spot for Estonia and Finland (15 min), Spanish **PVPC 2.0TD** periods, **Ukrainian two-zone** 4.32 / 2.16 UAH/kWh with scheduled outage queues |
| Dispatch | The one function that turns stores, demand and mode into the 11 allowed flows | — |
| Optimiser | 2-D dynamic programme over battery × EV energy, 72 steps of 30 min (36 h), bilinear value interpolation | Forecast P50 |
| Forecasts | P10 / P50 / P90 for solar, load and price, with error that shrinks as the target time gets closer | Seeded from the day's truth |
| Outages | Island forward simulation, shedding level 0–5, three autonomy numbers capped at 72 h, Storm Guard pre-charge | — |
| History | 12 past months from three representative days, plus the last 30 days simulated one by one | Per city × day type |

Four households, each with its own hardware and market:

| City | PV | Battery | EV | Tariff |
|---|---|---|---|---|
| **Tallinn** (default) | 10.0 kWp → 9,550 kWh/yr | 15 kWh usable, 8 kW, 90 % RTE | VW ID.4 Pro, 77 kWh | Nord Pool day-ahead (EE), 15-min |
| **Helsinki** | 9.0 kWp → 8,770 kWh/yr | 13.5 kWh usable, 11.5 kW, 89 % RTE | Kia EV9, 96 kWh | Nord Pool day-ahead (FI), 15-min |
| **Valencia** | 5.5 kWp → 8,970 kWh/yr | 10 kWh usable, 5 kW, 92 % RTE | Renault 5 E-Tech, 52 kWh | PVPC 2.0TD, 3 daily periods |
| **Lviv** | 6.0 kWp → 6,500 kWh/yr | 16 kWh usable, 8 kW, 91 % RTE | Nissan Leaf e+, 59 kWh | Two-zone, 4.32 / 2.16 UAH/kWh + scheduled outages |

Every saving Lumen reports is measured against the same house run on default rules without Lumen, simulated side
by side on the same weather and prices. Captured results: [`docs/assets/headline-numbers.md`](docs/assets/headline-numbers.md).

## Run it

1. **Start it.** macOS: double-click **`Start Lumen.command`**; the first time, right-click it → **Open** →
   **Open**. Windows: double-click **`Start Lumen.bat`**, and allow the firewall prompt so phones can connect.
   The first run downloads a private Node.js into `.runtime/` if needed, installs and builds. Later runs start in
   seconds.
2. **Read the terminal.** The Lumen mark, one block of addresses per network, a QR code for the phone, a QR code
   for the console, and the local address:

   <img src="docs/assets/screens/run-terminal.png" alt="The terminal after Start Lumen: addresses, a phone QR code, a console QR code and the local address, with numbered notes" width="100%">

3. **Open the screens.** The dashboard opens in the browser at `http://localhost:8080/`. On a phone on the same
   Wi-Fi or hotspot, scan the first QR code. Open `/console` in a second window or on a tablet to drive scenarios.
4. **Stop it.** Press Ctrl+C in the terminal or close the window.

The full guide, with three things to try from the console and troubleshooting, is in
**[docs/RUN.md](docs/RUN.md)**.

## Scenario console

`/console` drives the same engine every other screen reads. Every change reaches all connected screens within one
tick.

<img src="docs/assets/screens/console-1440x900.png" alt="Operator console with the scenario, clock, grid, household, story and reset panels" width="100%">

<details>
<summary><b>Console controls</b></summary>

| Panel | Control | What it does |
|---|---|---|
| **Scenario** | City | Tallinn · Helsinki · Valencia · Lviv. Rebuilds the world and keeps the local hour. |
| | Day type | Average · Peak summer · Peak winter. Peak winter in Tallinn is below zero. |
| | Weather | Auto · Clear · Partly cloudy · Overcast · **Rain** · Snow on panels · Storm |
| **Clock** | Play / Pause, speed | 1× · 60× · 300× · 1800× · 3600× |
| | Jump to | 06 · 09 · 12 · 15 · 18 · 21 · 00. Forward only, up to 24 h, with hourly re-plans on the way. |
| **Grid** | Outage | 1 h · 4 h · 12 h · 2 d · 3 d · until restored; now, at day or at night |
| | Restore grid | Ends the outage |
| | Storm warning | ETA 1 / 3 / 6 h, then no outage or a 1 / 4 / 12 h outage. Storm Guard pre-charges the battery and the car. |
| | Price spike | ×3 for 2 h, starting now |
| **Household** | EV arrive | Plugs the car in at 20 / 40 / 60 % |
| | EV depart | Unplugs the car |
| | Boosts | Sauna, oven or heat pump forced on |
| | AI | Smart (AI) · Self-consumption · Backup strategy |
| **Story mode** | Stories | *Tallinn winter blackout* · *Valencia summer arbitrage* · *Lviv scheduled outages*, or Stop |
| **Reset** | Reset → Yes, reset | Starts the current city and day type over |
| **Readout / Clients / URLs** | — | Live numbers, the connected screens and their roles, the addresses and QR codes |

On the dashboard, each console event opens the **hero notice** (weather, outage, restore, storm, price, story
caption). It folds into its pill after 6 s; add `?notice-hold` to the URL to keep it open.

</details>

## Development

```bash
npm ci            # install into node_modules (nothing system-wide)
npm run dev       # tsx watch: server + dashboard at http://localhost:8080, reloads on save
npm run build     # vite build of the web apps + esbuild of the server into .build/
npm start         # the launcher without opening a browser
npm test          # vitest: sim, server, shared, launcher and web unit tests
npm run e2e       # Playwright: dashboard, phone, console, connect, no console errors
npm run lint      # eslint
npm run typecheck # tsc for every area (sim, server, desktop, console, mobile, web, tooling)
npm run check     # lint + typecheck + test + build
```

`npm run build && PORT=8585 node .build/server.mjs` runs the production bundle on its own. The capture scripts
drive that server over the console WebSocket:
[`scripts/capture/screens.mjs`](scripts/capture/screens.mjs) renders the banner and every image in this README,
and [`scripts/capture/numbers.mjs`](scripts/capture/numbers.mjs) prints the headline numbers.

<details>
<summary><b>Project layout</b></summary>

```text
LUMEN-Home/
├── Start Lumen.command      macOS launcher (runs start.sh)
├── Start Lumen.bat          Windows launcher (runs scripts/launcher/bootstrap.ps1)
├── start.sh                 finds or downloads Node into .runtime/, then runs scripts/launch.mjs
├── config/                  tsconfigs per area, vite, vitest, playwright, eslint
├── scripts/
│   ├── launch.mjs           install, build, ask for an optional OpenAI key, start the server
│   ├── build-server.mjs     esbuild bundle of src/server → .build/server.mjs
│   ├── launcher/            Windows bootstrap and the launcher's pure helpers
│   └── capture/             screens.mjs, numbers.mjs and lib/ (banner, terminal, WebSocket client)
├── src/
│   ├── shared/              contract.ts (the wire protocol), formatting, fixtures
│   ├── sim/                 the engine: solar, PV, thermal, tariffs, flows, optimiser, outages
│   ├── server/              HTTP + static files, WebSocket hub, Ask Lumen, story mode, network banner
│   └── web/
│       ├── app/             router, live store, WebSocket client, brand tokens, sky
│       ├── components/      flow house, weather, charts, drawers, ui
│       ├── desktop/         Home, Energy, Plan, Bill, Backup, Devices
│       ├── mobile/          phone PWA: tabs, house figure, sheets, icons
│       ├── console/         operator console
│       ├── connect/         connect / QR page
│       └── assistant/       Ask Lumen drawer
├── tests/                   sim, server, shared, launcher, web (vitest) and e2e (Playwright)
└── docs/                    RUN.md, brand-guidelines.md, assets/
```

</details>

## Licence

Apache-2.0, see [`LICENSE`](LICENSE). © 2026 Tayyab Tahir.
