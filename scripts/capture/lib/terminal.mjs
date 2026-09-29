// The run guide's terminal picture: starts the built server (.build/server.mjs) on a spare port, records what it
// prints up to "Press Ctrl+C to stop Lumen.", stops it, and lays the text out as an annotated terminal window.
// The launchers (Start Lumen.command / .bat → scripts/launch.mjs) print exactly this block from the same server.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');

/** Colour escape codes, in case a terminal library ignores NO_COLOR. */
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

/** Runs the server on `port` and resolves with its startup output. */
export function captureServerBanner(port, timeoutMs = 20_000) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(port), FORCE_COLOR: '0', NO_COLOR: '1' };
    delete env.OPENAI_API_KEY;
    const child = spawn(process.execPath, [path.join(root, '.build/server.mjs')], { cwd: root, env });
    let out = '';
    const done = (err) => {
      clearTimeout(timer);
      child.kill('SIGINT');
      if (err) reject(err);
      else resolve(out.replace(ANSI, '').replace(/\s+$/, ''));
    };
    const timer = setTimeout(() => done(new Error('server banner not printed in time')), timeoutMs);
    const onData = (buf) => {
      out += buf.toString('utf8');
      if (out.includes('Press Ctrl+C to stop Lumen.')) done();
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', done);
  });
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Callouts: the first line matching `match` gets badge `n` and the note beside it. */
const NOTES = [
  { match: /^Ask Lumen:/, text: 'No OpenAI key: Ask Lumen answers offline.' },
  { match: /Lumen Home$/, text: 'The Lumen mark and name: the server is up.' },
  { match: /^\s+Dashboard\s/, text: 'Addresses on each network (Wi-Fi, cable, hotspot).' },
  { match: /Share this address/, text: 'Or type this into the phone\'s browser.' },
  { match: /^\s+Scan with a phone camera/, text: 'Phone QR: opens the phone app at /m.' },
  { match: /^\s+Scan to open the operator console/, text: 'Console QR: opens /console on a second device.' },
  { match: /^\s+On this computer:/, text: 'Open on this laptop. Ctrl+C stops Lumen.' },
];

export function buildTerminalHtml(text) {
  const mono = readFileSync(path.join(root, 'node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2')).toString('base64');
  const sans = readFileSync(path.join(root, 'node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2')).toString('base64');
  const sans600 = readFileSync(path.join(root, 'node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2')).toString('base64');
  const lines = text.split('\n');
  const used = new Set();
  const rows = lines.map((line) => {
    const i = NOTES.findIndex((n, k) => !used.has(k) && n.match.test(line));
    if (i >= 0) used.add(i);
    const note = i >= 0 ? `<span class="badge">${i + 1}</span><span class="note">${esc(NOTES[i].text)}</span>` : '';
    const qr = /[▄▀█]/.test(line) ? ' qr' : '';
    return `<div class="row${qr}"><pre>${esc(line) || ' '}</pre><div class="ann">${note}</div></div>`;
  });
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: 'Plex Mono'; src: url(data:font/woff2;base64,${mono}) format('woff2'); }
@font-face { font-family: 'Plex Sans'; font-weight: 400; src: url(data:font/woff2;base64,${sans}) format('woff2'); }
@font-face { font-family: 'Plex Sans'; font-weight: 600; src: url(data:font/woff2;base64,${sans600}) format('woff2'); }
* { margin: 0; padding: 0; box-sizing: border-box; }
body { background: #FAF7F2; padding: 28px; width: 1180px; font-family: 'Plex Sans', sans-serif; }
.win { border-radius: 12px; overflow: hidden; background: #14181F; box-shadow: 0 10px 30px rgba(29,26,23,.18); }
.bar { height: 34px; background: #232933; display: flex; align-items: center; gap: 8px; padding: 0 14px; }
.bar i { width: 12px; height: 12px; border-radius: 50%; display: block; }
.bar b { margin-left: 12px; color: #9FA6B2; font-weight: 400; font-size: 13px; }
.body { padding: 14px 0 18px; }
.row { display: grid; grid-template-columns: 660px 1fr; align-items: center; height: 18px; }
.row.qr { height: auto; }
.row.qr pre { line-height: 1.2; }
pre { font-family: 'Plex Mono', monospace; font-size: 13px; line-height: 18px; color: #E6EAF0; padding-left: 18px; white-space: pre; }
.ann { display: flex; align-items: center; gap: 10px; padding-right: 18px; height: 18px; white-space: nowrap; overflow: visible; }
.badge { flex: none; width: 22px; height: 22px; border-radius: 50%; background: #8AD6EA; color: #14181F; font-weight: 600; font-size: 12px; display: grid; place-items: center; }
.note { color: #C9CED6; font-size: 13px; line-height: 1.35; }
</style></head><body><div class="win">
<div class="bar"><i style="background:#E0474A"></i><i style="background:#FAB219"></i><i style="background:#2FA84F"></i><b>Start Lumen</b></div>
<div class="body">${rows.join('')}</div></div></body></html>`;
}
