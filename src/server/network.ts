// LAN discovery for the startup banner and the /connect page: which addresses phones can reach, in what order.
import type { Server } from 'node:http';
import type { NetworkInterfaceInfo } from 'node:os';
import type { UrlEntry } from '../shared/api';

export type IfaceKind = UrlEntry['kind'];

export interface RankedIface {
  name: string;
  address: string;
  kind: IfaceKind;
}

const KIND_ORDER: Record<IfaceKind, number> = { wifi: 0, hotspot: 1, ethernet: 2, other: 3, vpn: 4, virtual: 5 };

const VPN = /(utun|ipsec|ppp|^tun|^tap|tailscale|wireguard|^wg|zerotier|^zt|vpn)/i;
const VIRTUAL = /(docker|veth|virbr|^br-|vmnet|vboxnet|vethernet|hyper-v|loopback)/i;

/** Best guess of what kind of link an interface is, from its OS name and address. */
export function classifyInterface(name: string, address: string, platform: NodeJS.Platform): IfaceKind {
  if (address.startsWith('192.168.137.')) return 'hotspot'; // Windows Mobile Hotspot default subnet
  if (VPN.test(name) || address.startsWith('100.')) return 'vpn';
  if (VIRTUAL.test(name)) return 'virtual';
  if (platform === 'darwin') {
    if (name === 'en0') return 'wifi';
    if (/^bridge\d+$/.test(name)) return 'hotspot'; // macOS Internet Sharing
    if (/^en\d+$/.test(name)) return 'ethernet';
    return 'other';
  }
  if (platform === 'win32') {
    if (/(wi-?fi|wlan|wireless)/i.test(name)) return 'wifi';
    if (/local area connection\*/i.test(name)) return 'hotspot';
    if (/ethernet/i.test(name)) return 'ethernet';
    return 'other';
  }
  if (/^(wl|wlan)/.test(name)) return 'wifi';
  if (/^(ap\d|uap)/.test(name)) return 'hotspot';
  if (/^(eth|en[ops])/.test(name)) return 'ethernet';
  return 'other';
}

/** Non-internal IPv4 addresses a phone could reach, Wi-Fi first, then hotspot/bridge, then the rest. */
export function rankInterfaces(
  ifaces: NodeJS.Dict<NetworkInterfaceInfo[]>,
  platform: NodeJS.Platform,
): RankedIface[] {
  const out: RankedIface[] = [];
  for (const [name, infos] of Object.entries(ifaces)) {
    for (const info of infos ?? []) {
      if (info.family !== 'IPv4' || info.internal || info.address.startsWith('169.254.')) continue;
      out.push({ name, address: info.address, kind: classifyInterface(name, info.address, platform) });
    }
  }
  return out.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name));
}

export interface SurfaceUrls {
  dashboard: string;
  phone: string;
  console: string;
  connect: string;
}

export function buildUrls(host: string, port: number): SurfaceUrls {
  const base = `http://${host}:${port}`;
  return { dashboard: `${base}/`, phone: `${base}/m`, console: `${base}/console`, connect: `${base}/connect` };
}

export function urlEntries(ranked: RankedIface[], port: number): UrlEntry[] {
  return ranked.map((r) => ({ ...r, ...buildUrls(r.address, port) }));
}

const KIND_LABEL: Record<IfaceKind, string> = {
  wifi: 'Wi-Fi', hotspot: 'Hotspot', ethernet: 'Cable', other: 'Network', vpn: 'VPN', virtual: 'Virtual network',
};

const WORDMARK = ['    __', '   /  \\    Lumen Home', '   \\__/    the energy brain of your home'];

export interface BannerInput {
  entries: UrlEntry[];
  port: number;
  /** Renders a QR code for a URL as terminal text (injected so tests stay deterministic). */
  qr: (text: string) => string;
  /** Defaults to the running process's platform; tests override it for deterministic output. */
  platform?: NodeJS.Platform;
}

const WIN32_FIREWALL_HINT =
  "  If phones can't connect, allow Node.js on Public networks when Windows Firewall asks (or switch this Wi-Fi to Private).";

/** Startup banner. URLs sit alone at the end of their line (no box characters) so they copy cleanly. */
export function renderBanner({ entries, port, qr, platform = process.platform }: BannerInput): string {
  const lines = ['', ...WORDMARK, ''];
  if (entries.length === 0) {
    lines.push('  No network found. Connect this computer to Wi-Fi or a phone hotspot, then restart Lumen.', '');
  }
  for (const e of entries) {
    lines.push(
      `  ${KIND_LABEL[e.kind]} (${e.name})`,
      `    Dashboard       ${e.dashboard}`,
      `    Phone           ${e.phone}`,
      `    Console         ${e.console}`,
      `    Connect screen  ${e.connect}`,
      `    Share this address: ${e.address}:${port}`,
      '',
    );
  }
  // Windows Firewall's first-connection prompt is the #1 "phone can't reach the dashboard" support question;
  // macOS doesn't show an equivalent prompt for a plain `node` process, so nothing is added there.
  if (platform === 'win32' && entries.length > 0) {
    lines.push(WIN32_FIREWALL_HINT, '');
  }
  const primary = entries[0];
  if (primary) {
    lines.push(`  Scan with a phone camera to open Lumen Home (${primary.phone})`, qr(primary.phone));
    lines.push(`  Scan to open the operator console (${primary.console})`, qr(primary.console));
  }
  lines.push(`  On this computer: http://localhost:${port}/`, '  Press Ctrl+C to stop Lumen.', '');
  return lines.join('\n');
}

/** Listen on `port`, moving up one port at a time (up to `maxTries`) while the port is busy. */
export function listenWithFallback(server: Server, port: number, maxTries = 10, host = '0.0.0.0'): Promise<number> {
  return new Promise((resolve, reject) => {
    let attempt = 0;
    const tryListen = (): void => {
      const candidate = port + attempt;
      const onError = (err: NodeJS.ErrnoException): void => {
        server.off('listening', onListening);
        if (err.code === 'EADDRINUSE' && attempt < maxTries) {
          attempt += 1;
          tryListen();
        } else {
          reject(err);
        }
      };
      const onListening = (): void => {
        server.off('error', onError);
        resolve(candidate);
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(candidate, host);
    };
    tryListen();
  });
}
