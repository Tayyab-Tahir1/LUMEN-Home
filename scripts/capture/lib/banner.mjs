// Builds the self-contained HTML for the README banner (1280×640): ambient day sky, an abstract flow-house
// motif in the fixed source colours, and the Lumen wordmark. Fonts are inlined as data URIs from the
// project's own @fontsource packages so Playwright can render it with `file://` and nothing reaches the
// network. docs/brand-guidelines.md §1/§3 is the source of truth for every colour and the mark geometry.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const fontFile = (weight) =>
  readFileSync(path.join(root, `node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-${weight}-normal.woff2`)).toString(
    'base64',
  );

export function buildBannerHtml() {
  const sans400 = fontFile(400);
  const sans600 = fontFile(600);

  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
@font-face { font-family: 'IBM Plex Sans'; font-weight: 400; src: url(data:font/woff2;base64,${sans400}) format('woff2'); }
@font-face { font-family: 'IBM Plex Sans'; font-weight: 600; src: url(data:font/woff2;base64,${sans600}) format('woff2'); }
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { width: 1280px; height: 640px; overflow: hidden; font-family: 'IBM Plex Sans', sans-serif; }
.stage {
  position: relative; width: 1280px; height: 640px;
  background: linear-gradient(180deg, #DCEBF2 0%, #EEF4EE 46%, #FAF7F2 100%);
}
.sun {
  position: absolute; top: -180px; right: -120px; width: 520px; height: 520px; border-radius: 50%;
  background: radial-gradient(circle, rgba(227,199,102,.55) 0%, rgba(227,199,102,0) 70%);
}
.grain {
  position: absolute; inset: 0;
  background-image: radial-gradient(rgba(29,26,23,.035) 1px, transparent 1px);
  background-size: 3px 3px;
}
.wordmark {
  position: absolute; left: 96px; top: 116px; display: flex; align-items: center; gap: 18px;
}
.mark { width: 64px; height: 64px; }
.name { font-size: 52px; font-weight: 600; letter-spacing: -0.01em; color: #1D1A17; }
.name b { font-weight: 400; color: #5E5750; margin-left: 4px; }
.tagline {
  position: absolute; left: 98px; top: 202px; max-width: 560px;
  font-size: 22px; line-height: 1.45; color: #5E5750; font-weight: 400;
}
.tagline strong { color: #1D1A17; font-weight: 600; }
.pillrow { position: absolute; left: 98px; top: 330px; display: flex; gap: 10px; }
.pill {
  font-size: 13px; font-weight: 600; padding: 7px 14px; border-radius: 999px; letter-spacing: .01em;
  color: #FAF7F2; display: flex; align-items: center; gap: 7px;
}
.pill i { width: 8px; height: 8px; border-radius: 50%; background: currentColor; opacity: .9; display: block; }
.pill.pv { background: #C98500; }
.pill.batt { background: #199E70; }
.pill.ev { background: #3987E5; }
.pill.grid { background: #6B7280; }
.house {
  position: absolute; right: 70px; bottom: 40px; width: 560px; height: 420px;
}
</style></head>
<body>
<div class="stage">
  <div class="sun"></div>
  <div class="grain"></div>

  <svg class="house" viewBox="0 0 560 420" fill="none" xmlns="http://www.w3.org/2000/svg">
    <!-- ground shadow -->
    <ellipse cx="300" cy="392" rx="230" ry="18" fill="#1D1A17" opacity="0.06"/>

    <!-- cable flows into the house, source-coloured, per brand-guidelines §7 -->
    <path d="M60 150 C 160 150, 190 210, 250 235" stroke="#C98500" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 14" opacity="0.9"/>
    <circle cx="100" cy="153" r="4" fill="#E3C766"/>
    <circle cx="180" cy="185" r="4" fill="#E3C766"/>
    <path d="M40 330 C 130 330, 170 300, 245 268" stroke="#199E70" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 14" opacity="0.9"/>
    <circle cx="90" cy="325" r="4" fill="#3FCB98"/>
    <circle cx="170" cy="300" r="4" fill="#3FCB98"/>
    <path d="M500 300 C 430 300, 400 280, 330 262" stroke="#3987E5" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 14" opacity="0.9"/>
    <circle cx="465" cy="292" r="4" fill="#6AA8F0"/>
    <circle cx="390" cy="272" r="4" fill="#6AA8F0"/>

    <!-- house body -->
    <path d="M170 240 L 300 150 L 430 240 L 430 380 L 170 380 Z" fill="#FFFFFF" stroke="#1D1A17" stroke-opacity="0.12" stroke-width="2"/>
    <path d="M150 250 L 300 140 L 450 250 L 430 262 L 300 168 L 170 262 Z" fill="#1D1A17"/>

    <!-- PV roof panel -->
    <path d="M225 205 L 300 158 L 340 182 L 265 230 Z" fill="#C98500"/>
    <path d="M245 199 L 260 190 M 275 218 L 290 209" stroke="#E3C766" stroke-width="2" opacity="0.7"/>

    <!-- windows: warm glow -->
    <rect x="196" y="280" width="46" height="56" rx="3" fill="#FFD9A0"/>
    <rect x="358" y="280" width="46" height="56" rx="3" fill="#FFD9A0"/>
    <rect x="280" y="300" width="40" height="80" rx="3" fill="#1E2633"/>

    <!-- battery pack -->
    <rect x="70" y="300" width="46" height="66" rx="6" fill="#199E70"/>
    <rect x="84" y="292" width="18" height="10" rx="2" fill="#199E70"/>
    <rect x="80" y="322" width="26" height="8" rx="2" fill="#3FCB98"/>

    <!-- EV -->
    <rect x="440" y="322" width="92" height="42" rx="10" fill="#3987E5"/>
    <rect x="452" y="308" width="60" height="24" rx="8" fill="#3987E5"/>
    <circle cx="462" cy="364" r="11" fill="#1D1A17" opacity="0.85"/>
    <circle cx="512" cy="364" r="11" fill="#1D1A17" opacity="0.85"/>

    <!-- grid pole, graphite -->
    <rect x="34" y="150" width="8" height="180" rx="2" fill="#6B7280"/>
    <rect x="14" y="150" width="48" height="8" rx="2" fill="#6B7280"/>
  </svg>

  <div class="wordmark">
    <svg class="mark" viewBox="0 0 24 24"><path d="M12 2.5 20.2 7.25v9.5L12 21.5 3.8 16.75v-9.5L12 2.5Z" fill="none" stroke="#1D1A17" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="3.6" fill="#0F6E8C"/></svg>
    <div class="name">Lumen<b>Home</b></div>
  </div>
  <div class="tagline"><strong>The energy brain</strong> of a solar + battery + EV home — every kilowatt, the month's bill, and how long the lights stay on.</div>
  <div class="pillrow">
    <div class="pill pv"><i></i>Solar</div>
    <div class="pill batt"><i></i>Battery</div>
    <div class="pill ev"><i></i>EV</div>
    <div class="pill grid"><i></i>Grid</div>
  </div>
</div>
</body></html>`;
}
