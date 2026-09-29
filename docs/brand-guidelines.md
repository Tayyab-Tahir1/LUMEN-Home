# Lumen Home — Brand Guidelines v1.0

Source of truth for every surface. Tokens live in `src/web/app/brand/tokens.css`; if the two disagree, this file wins.

## Quick Reference

| Element | Value |
|---------|-------|
| Primary Color | #0F6E8C |
| Secondary Color | #C9622A |
| Primary Font | IBM Plex Sans |
| Data Font | IBM Plex Mono (tabular-nums) |
| Voice | Calm, certain, number-first, plain language |
| Mark | "Cell" — hexagon outline with an energised core |

## 1. Color Palette

### Primary Colors

| Name | Hex | RGB | Usage |
|------|-----|-----|-------|
| Fjord Teal | #0F6E8C | rgb(15,110,140) | Primary actions, links, focus ring, selected nav |
| Fjord Teal Dark | #0A5268 | rgb(10,82,104) | Hover/pressed on primary |

### Secondary Colors

| Name | Hex | RGB | Usage |
|------|-----|-----|-------|
| Copper | #C9622A | rgb(201,98,42) | Secondary emphasis, savings callouts, the "Lumen acted" marker |
| Mark Cyan | #8AD6EA | rgb(138,214,234) | Mark core in normal state, glow on dark |

### Energy Source Colors (fixed, CVD-validated — never reassign, never use decoratively)

| Source | Hex | Glow / on-dark | Usage |
|--------|-----|----------------|-------|
| Solar (PV) | #C98500 | #E3C766 | PV node, PV→* flows, PV bars |
| Grid | #6B7280 | #9FA1A3 | Grid node, grid import flows, export arrives here in the SOURCE colour (graphite: worst CVD ΔE00 19.4, was violet #9085E9 at 1.9 vs EV for protanopes) |
| Battery | #199E70 | #3FCB98 | Battery node, battery discharge flows, SoC ring |
| EV | #3987E5 | #6AA8F0 | EV node, V2H flows, EV SoC |
| Home / Load | #D95926 | #F08A5D | Home node, appliance bars, load totals |

Rule: a flow is always drawn in its **source** colour (PV→Grid export is amber, Grid→EV charging is graphite).
Fixed legend order everywhere: Solar · Battery · EV · Grid · Home.

### Neutral Palette

| Name | Hex | RGB | Usage |
|------|-----|-----|-------|
| Background | #FAF7F2 | rgb(250,247,242) | Customer app page background (day) |
| Surface | #FFFFFF | rgb(255,255,255) | Cards, drawers |
| Surface Sunk | #F2EDE4 | rgb(242,237,228) | Wells, tracks, inactive segments |
| Text Primary | #1D1A17 | rgb(29,26,23) | Headings, body, numbers |
| Text Secondary | #5E5750 | rgb(94,87,80) | Labels, captions |
| Border | #E4DDD2 | rgb(228,221,210) | Dividers, card outlines |

### Semantic Colors (reserved; always paired with an icon + label)

| State | Hex | Usage |
|-------|-----|-------|
| Success | #2FA84F | Grid restored, target reached, savings realised |
| Warning | #FAB219 | Storm watch, price spike, low reserve |
| Serious | #EC835A | Shedding active, EV below departure target |
| Error | #E0474A | Grid outage / island mode, faults |
| Info | #0F6E8C | Neutral notices |

### Home State (drives the mark core, header badge, and ambient skin)

| State | Core | Skin |
|-------|------|------|
| Grid-connected | #8AD6EA | Ambient sky (time of day) |
| Storm watch | #FAB219 | Ambient sky + amber watch banner |
| Island mode (outage) | #E0474A | Night palette; shed rooms dark, powered rooms glow |
| Restored | #2FA84F (60 s) | Back to ambient |

### Ambient Sky (background gradient keyed to simulated sun elevation)

| Phase | Top | Bottom |
|-------|-----|--------|
| Night | #0E1A2B | #1B2A40 |
| Dawn | #F6C9A8 | #FAF7F2 |
| Day | #DCEBF2 | #FAF7F2 |
| Dusk | #E8A987 | #F3E6DA |
| Island (any time) | #0B1220 | #141D2E |

Interpolate between phases; text contrast must stay ≥ 4.5:1 — switch ink to #EDE9E3 when the top stop luminance < 0.2.

### Console (operator, dark, utilitarian)

| Name | Hex |
|------|-----|
| BG | #0F1216 |
| Panel | #151A21 |
| Panel 2 | #1B222B |
| Line | #273040 |
| Line 2 | #324056 |
| Ink | #E6EAF0 |
| Ink 2 | #9AA6B6 |
| Ink 3 | #7C8797 |

### Accessibility
- Body text ≥ 4.5:1, large numbers ≥ 3:1. Source colours are never the only carrier of meaning: nodes carry icon + label.
- Focus ring 2 px Fjord Teal + 2 px offset, visible on every interactive element (house objects included).
- `prefers-reduced-motion`: particles become static dashed arrows with kW labels; no parallax.

## 2. Typography

### Font Stack
- UI: `"IBM Plex Sans", system-ui, sans-serif` — 400 / 500 / 600
- Numbers, units, timestamps, IDs: `"IBM Plex Mono", ui-monospace, monospace` — 400 / 500, `font-variant-numeric: tabular-nums`
- Self-hosted via @fontsource (the venue may be offline). No other families.

### Type Scale

| Element | Size (Desktop) | Size (Mobile) | Weight | Line Height |
|---------|----------------|---------------|--------|-------------|
| Hero number (autonomy, live kW) | 56px Mono | 40px Mono | 500 | 1.0 |
| H1 | 32px | 26px | 600 | 1.2 |
| H2 | 22px | 20px | 600 | 1.25 |
| H3 | 17px | 16px | 600 | 1.3 |
| Body | 15px | 15px | 400 | 1.5 |
| Small | 13px | 13px | 400 | 1.45 |
| Caption / unit | 12px | 12px | 500 | 1.4 |
| Console body | 12px | — | 400 | 1.4 |

Units sit next to numbers at 60 % size in Text Secondary: **3.4** kW. Never round live kW below 0.1 resolution.

## 3. Logo Usage

### Variants

| Variant | File | Use Case |
|---------|------|----------|
| Mark (dark ink) | docs/assets/lumen-mark.svg / `<LumenMark/>` | Header, favicon, console |
| Mark (light ink) | `<LumenMark ink="#1D1A17"/>` | Customer app on light sky |
| Wordmark | "Lumen" in Plex Sans 600, letter-spacing -0.01em, followed by "Home" in 400 | App header, README |
| App icon | White mark on Fjord Teal, maskable safe zone | PWA / home-screen |

Geometry: hexagon path `M12 2.5 20.2 7.25v9.5L12 21.5 3.8 16.75v-9.5L12 2.5Z`, stroke 1.8 on a 24 grid, round joins;
core circle r 3.6 at the centre. Core colour = home state (table above). Never fill the hexagon, never rotate it,
never use source colours on the mark, minimum size 16 px.

## 4. Voice & Tone

Lumen talks like a calm, competent engineer who lives in the house: short sentences, real numbers, no jargon.

| Do | Don't |
|----|-------|
| "Your home can run **14 h 20 min** on battery. Turning off the sauna adds 6 h." | "Autonomy estimation module output: 14.33 h" |
| "Charging the car 01:00–04:00 when power costs 3.1 c/kWh. Saves €2.40 tonight." | "Optimisation schedule applied successfully!" |
| "Grid is down since 18:42. Everything important is on." | "⚠️ CRITICAL FAILURE ⚠️" |
| "Storm expected at 21:00 — filling the battery to 100 % now." | "AI magic is protecting you" |

Every automated action in the decision feed answers: **what** Lumen did, **why** (the number that triggered it),
**what it gains** (money, hours, kWh). Currency is local (EUR; UAH for Lviv). Times 24-hour. Decimal point.

## 5. Iconography & Illustration
- Icons: lucide-react, 1.75 stroke, 20 px default; never emoji as icons.
- House illustration: isometric 30° grid, flat planes with 3 tones per surface (light / mid / shade), 1 px darker
  edges, warm neutrals for the building, source colours only on energy objects (panels, battery, EV, grid pole,
  cables). Windows glow warm (#FFD9A0) when their room has power, go dark (#1E2633) when shed.
- Flow particles: circles 9–15 px (by kW) in the source colour with a white core highlight and a soft glow; speed and
  density ∝ kW. Cables: a 5 px warm-neutral conduit with a 7 px casing, always visible; energised core 8–16 px in the
  source colour with halo strokes. Projector-readable from the back of a room (user decision, 25 Sep).
- Phone (`/m`) uses a flat 2D hub-and-spoke diagram instead of the house: nodes ≥ 76 px (Home ≥ 100 px), icons ≥ 34 px,
  tracks ≥ 8 px, energised spokes 9–16 px, dots ≥ 10 px.

## 6. Motion
- Durations 150 ms (UI feedback) / 300 ms (panels, drawers) / 600 ms (mode transitions). Ease `cubic-bezier(0.16,1,0.3,1)`.
- Numbers tween, never jump. Mode change (grid → island) = 600 ms dim of the sky + a single pulse on the mark core.
- Particle count capped (desktop 100; phone diagram 24 dots).

## 7. Data Visualization
- Stacked areas / bars use the fixed source order and colours; baseline "without Lumen" is a dashed Text Secondary line.
- Forecast bands: P10–P90 as the source colour at 18 % opacity, median as a 1.5 px line; "now" as a vertical hairline.
- Prices: stepped line in Text Primary; cheap windows tinted Battery green at 10 %, peak windows tinted Home at 10 %.
- Sign convention in UI copy: "importing 2.1 kW", "exporting 0.7 kW", "charging +2.4 kW", "discharging −1.8 kW".
