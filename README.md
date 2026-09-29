<div align="center">

<img src="docs/assets/banner.png" alt="Lumen Home — the energy brain of a solar + battery + EV home" width="100%">

<br>

**The energy brain of a solar + battery + EV home: every kilowatt, the month's bill, and how long the lights stay on.**

<br>

[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](config/tsconfig.base.json)
[![React 19](https://img.shields.io/badge/React-19-149eca?style=for-the-badge&logo=react&logoColor=white)](src/web/)
[![Node 24](https://img.shields.io/badge/Node-24-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](package.json)
[![Tailwind 4](https://img.shields.io/badge/Tailwind_CSS-4-06b6d4?style=for-the-badge&logo=tailwindcss&logoColor=white)](src/web/app/brand/)

[![Tests](https://img.shields.io/badge/tests-683_passing-2fa84f?style=flat-square)](tests/)
[![License](https://img.shields.io/badge/license-Apache--2.0-7c8797?style=flat-square)](LICENSE)

</div>

---

## The problem

Solar-plus-battery-plus-EV homes are becoming normal — and they are flying blind. The panels make power the meter
never sees used well, the battery cycles on a factory default, the car charges the moment it is plugged in
whatever the price is doing, and when the grid goes down nobody in the house knows whether that means twenty
minutes or two days. The hardware got smart. Nothing is running it.

## What Lumen Home does

<table>
<tr><td width="50%" valign="top">

### See every kilowatt
The dashboard's hero is a live house: solar, battery, EV and grid, with power flowing between them in the
colour of its source, updating four times a second. Click anything — the battery, the car, a room — for the
numbers behind it.

<img src="docs/assets/screens/desktop-drawer-battery-1440x900.png" alt="Desktop dashboard with the battery drawer open" width="100%">

</td><td width="50%" valign="top">

### Save automatically
A day-ahead optimiser plans battery and EV charging against real tariff shapes — Nord Pool day-ahead spot,
Spanish PVPC periods, Ukrainian two-zone pricing — and explains every move in plain language with the euros or
hryvnia it saved.

<img src="docs/assets/screens/desktop-plan-1440x900.png" alt="Plan page with the forecast bands and AI plan timeline" width="100%">

</td></tr>
<tr><td width="50%" valign="top">

### Stay powered in a blackout
The moment the grid drops, the house measures how long it can run — as-is, with smart load shedding, and with
the EV plugged in as a second battery — and sheds comfort loads on its own to reach sunrise or the announced
restore time.

<img src="docs/assets/screens/desktop-home-island-1440x900.png" alt="Desktop dashboard in island mode during an outage" width="100%">

</td><td width="50%" valign="top">

### Ask Lumen
A chat panel answers straight from the live state of the house — "how long can we run on battery tonight?",
"why is the car charging now?" — and proposes actions (change the reserve, boost the car) that only take effect
once you tap confirm.

<img src="docs/assets/screens/mobile-home-grid-390x844.png" alt="Phone app home tab with the live power-flow diagram" width="46%">

</td></tr>
</table>

## Headline results

Captured live from the running product with [`scripts/capture/numbers.mjs`](scripts/capture/numbers.mjs) — it
connects over the same WebSocket the operator console uses, drives the scenario, and prints the table below
verbatim. Nothing here is estimated.

### Blackout autonomy — Tallinn, winter night, 20:00

| | As-is (no help) | Smart shedding | + the car (V2H) |
|---|---|---|---|
| Hours the house stays powered | **2.3 h** | **19.3 h** | **20.8 h** |

Captured live at 20:00 local, weather "overcast", goal "sunrise" (reaches: no / yes / yes).

### Projected monthly bill vs without Lumen — average day, per city

| City | With Lumen (projected) | Without Lumen | Saved | |
|---|---|---|---|---|
| Tallinn | €20.27/mo | €41.68/mo | €21.42/mo | **51%** |
| Helsinki | €32.85/mo | €46.77/mo | €13.91/mo | **30%** |
| Valencia | €21.03/mo | €28.95/mo | €7.92/mo | **27%** |
| Lviv | ₴301.70/mo | ₴572.49/mo | ₴270.79/mo | **47%** |

### 12-month totals — Tallinn

| | With Lumen | Without Lumen | Saved |
|---|---|---|---|
| Annual bill (12 months, seeded history) | €1,014.36 | €1,565.46 | €551.10 (**35%**) |
| PV produced | 9,861 kWh | — | — |
| Grid imported | 6,627 kWh | — | — |

_Full output: [`docs/assets/headline-numbers.md`](docs/assets/headline-numbers.md)._

## The intelligence inside

Lumen Home runs a **physics-based digital twin of the house** — solar geometry and a PVGIS-calibrated PV model,
an RC heat-pump thermal model, and a tariff engine covering Nord Pool day-ahead, Spanish PVPC and Ukrainian
two-zone pricing — and plans against it, live:

- **DP optimiser** — a two-dimensional dynamic program over battery and EV state of charge, 36 hours ahead in
  30-minute steps, re-solved in under 25 ms whenever the forecast or the plan drifts.
- **Storm Guard** — on a storm warning, pre-charges the battery to 100% and the EV to its storm target before
  the wind hits, and says so.
- **Outage shedding, three levels** — the instant the grid drops, Lumen reports how long the house lasts as-is,
  with smart shedding of comfort loads, and with the EV plugged in as backup, and re-checks every 15 minutes of
  house time.
- **P10–P90 forecasts** — solar, load and price bands, not single lines, so the plan board shows what it is
  actually betting on.
- **Self-explaining decisions** — every automated action in the feed states what Lumen did, the number that
  triggered it, and what it gained, in the house's own currency.
- **Ask Lumen** — an OpenAI-backed assistant that answers from the live state and proposes whitelisted actions;
  every proposal needs a tap to confirm before anything changes, and it still answers useful questions offline
  if the key or the network is unavailable.

## Four homes, four climates

The same engine runs four households with independently calibrated hardware, PVGIS-anchored solar yield and a
tariff engine matched to the local market:

| City | PV | Battery | EV | Tariff |
|---|---|---|---|---|
| **Tallinn** (default, venue city) | 10.0 kWp → 9,550 kWh/yr | 15 kWh usable, 8 kW, 90% RTE | VW ID.4 Pro, 77 kWh | Nord Pool day-ahead (EE), 15-min |
| **Helsinki** | 9.0 kWp → 8,770 kWh/yr | 13.5 kWh usable, 11.5 kW, 89% RTE | Kia EV9, 96 kWh | Nord Pool day-ahead (FI), 15-min |
| **Valencia** | 5.5 kWp → 8,970 kWh/yr | 10 kWh usable, 5 kW, 92% RTE | Renault 5 E-Tech, 52 kWh | PVPC 2.0TD, 3 daily periods |
| **Lviv** | 6.0 kWp → 6,500 kWh/yr | 16 kWh usable, 8 kW, 91% RTE | Nissan Leaf e+, 59 kWh | Two-zone, 4.32 / 2.16 UAH/kWh + scheduled outages |

## Architecture

```mermaid
flowchart LR
  subgraph physics["Physics · src/sim (pure TS, no DOM/Node APIs)"]
    SOLAR["Solar geometry +<br/>PVGIS-calibrated PV"]
    LOAD["Heat-pump RC thermal model<br/>+ appliance loads"]
    TARIFF["Tariff engine<br/>Nord Pool · PVPC · UA two-zone"]
    FLOW["resolveFlows()<br/>the one dispatch function"]
    OPT["DP optimiser<br/>battery + EV, 36 h horizon"]
    OUT["Outage engine<br/>shedding levels · Storm Guard · autonomy"]
  end
  subgraph hub["Node · src/server"]
    HUB["WebSocket hub<br/>4 Hz snapshot + throttled slow state"]
    CHAT["Ask Lumen<br/>OpenAI tools + offline fallback"]
    STORY["Story mode"]
  end
  subgraph apps["React 19 · src/web"]
    DESK["Desktop dashboard /"]
    MOB["Mobile PWA /m"]
    CONS["Operator console /console"]
    CONN["Connect · QR /connect"]
  end
  SOLAR --> FLOW
  LOAD --> FLOW
  TARIFF --> FLOW
  FLOW --> OPT --> OUT --> HUB
  HUB <--> DESK
  HUB <--> MOB
  HUB <--> CONS
  HUB --> CONN
  CONS -. drives scenario .-> HUB
  CHAT <--> HUB
  STORY --> HUB
```

```text
LUMEN-Home/
├── Start Lumen.command · Start Lumen.bat · start.sh   one-click launchers (portable Node in .runtime/)
├── config/               tsconfig.base.json + per-area tsconfigs, vite/vitest/playwright configs, eslint.config.js
├── scripts/
│   ├── launcher/        portable-Node bootstrap, build-staleness checks (launch.mjs itself stays in scripts/)
│   └── capture/         screens.mjs · numbers.mjs — screenshot and numbers tooling
├── src/
│   ├── shared/           contract.ts (the wire protocol — single source of truth), format helpers
│   ├── sim/               the physics engine: solar, PV, loads, tariffs, flows, optimiser, outages, history
│   ├── server/           HTTP + static + WebSocket hub, Ask Lumen, story mode
│   └── web/
│       ├── app/           router, live-state store, brand tokens, ambient sky
│       ├── components/    flow-house, charts, drawers, ui
│       ├── desktop/       Home · Energy · Plan · Bill · Backup · Devices
│       ├── mobile/        phone PWA shell + bottom-tab pages
│       ├── console/       operator console
│       └── connect/       projector QR page
├── tests/{sim,server,web,launcher}/ · tests/e2e/
└── docs/                  brand-guidelines · assets/
```

## Quick start

### Run it — no terminal experience needed

1. **macOS**: double-click **`Start Lumen.command`**. The first time you open this folder, macOS blocks a new
   script from a plain double-click — right-click the file → **Open**, confirm **Open** in the dialog once, and
   every run after that is a normal double-click.
   **Windows**: double-click **`Start Lumen.bat`**.
2. A terminal window opens and talks you through it:
   - If Node.js isn't already on this machine, it downloads a private copy into `.runtime/` and verifies its
     checksum before using it — nothing is installed system-wide.
   - `Lumen Home: installing components. The first run takes a few minutes…` (skipped on later runs).
   - `Lumen Home: preparing the app…` (builds once; skipped if nothing changed).
   - A banner with every address this computer is reachable on, a QR code for a phone, a QR code for the
     operator console, and `Lumen Home is ready: http://localhost:8080/`.
3. **Open it on a phone**: scan the QR code, or type the printed `Share this address:` line into the phone's
   browser — phone and laptop just need to be on the same Wi-Fi or hotspot.
4. Close the terminal window (or press Ctrl-C in it) to stop Lumen.

### For developers

```bash
npm ci          # install (project-local; nothing system-wide)
npm run dev     # tsx watch — dashboard at http://localhost:8080, hot-reloads on save
npm run check   # lint + typecheck + unit tests + build — the full gate
npm run e2e     # Playwright: dashboard, mobile, console, connect, no-console-errors
```

`npm run build && PORT=8585 node .build/server.mjs` runs the production bundle standalone — the same path the
capture scripts in `scripts/capture/` drive to produce this README's screenshots and numbers.

## Scenario console

`/console` is the operator's dense, dark control surface — everything on it drives the same physics engine every
customer screen reads from, live:

| Control | What it does |
|---|---|
| **Scenario** | City × day type (average / peak summer / peak winter) × weather (clear / partly cloudy / overcast / rain / snow on panels / storm) |
| **Clock** | Jump to a local hour, run at 1×–3600×, pause |
| **Grid** | Start an outage (1 h – 3 d, or until restored), restore it, send a storm warning, spike the price |
| **Household** | Plug the EV in at a given charge, send it away, boost the sauna/oven/heat pump |
| **AI** | Switch strategy: off / advise / autopilot |
| **Story mode** | One click runs a scripted sequence — *Tallinn winter blackout*, *Valencia summer arbitrage*, *Lviv scheduled outages* — paced in real wall-clock seconds so it reads the same at any console clock speed |
| **Reset** | New random seed, same city/day type |

Every connected screen — the dashboard, phones, the console itself — updates from the same
broadcast within one tick.

## Integrations roadmap

The engine that plans today is the same engine a real install would run against hardware. Not yet wired to
physical devices — these are the next integrations:

- **Inverter** via SunSpec Modbus
- **Bidirectional EV charger** via OCPP 2.0.1 / ISO 15118-20 (V2H)
- **Smart meter** via the P1/HAN port
- **Day-ahead price feeds** (Nord Pool, PVPC) in place of the calibrated tariff model

## Author

**Tayyab Tahir** — engine, apps, AI and design.

<div align="center">

---

Apache-2.0 licensed — see [`LICENSE`](LICENSE).

<sub>© 2026 Tayyab Tahir</sub>

</div>
