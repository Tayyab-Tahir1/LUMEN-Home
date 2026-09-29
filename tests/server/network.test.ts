import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NetworkInterfaceInfo } from 'node:os';
import { describe, expect, it } from 'vitest';
import { buildUrls, listenWithFallback, rankInterfaces, renderBanner } from '../../src/server/network';

const v4 = (address: string, internal = false): NetworkInterfaceInfo => ({
  address, netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal, cidr: `${address}/24`,
});
const v6 = (address: string): NetworkInterfaceInfo => ({
  address, netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:00', internal: false,
  cidr: `${address}/64`, scopeid: 0,
});

describe('rankInterfaces', () => {
  it('lists non-internal IPv4 only, Wi-Fi first, then hotspot, then the rest (macOS)', () => {
    const ranked = rankInterfaces({
      lo0: [v4('127.0.0.1', true)],
      utun4: [v4('100.101.102.103')],
      en5: [v4('10.0.0.12')],
      bridge100: [v4('192.168.2.1')],
      en0: [v6('fe80::1'), v4('192.168.1.208')],
      en7: [v4('169.254.10.2')],
    }, 'darwin');
    expect(ranked.map((r) => [r.name, r.kind])).toEqual([
      ['en0', 'wifi'], ['bridge100', 'hotspot'], ['en5', 'ethernet'], ['utun4', 'vpn'],
    ]);
  });

  it('recognises Windows Wi-Fi and mobile hotspot adapters', () => {
    const ranked = rankInterfaces({
      'vEthernet (WSL)': [v4('172.28.0.1')],
      'Local Area Connection* 10': [v4('192.168.137.1')],
      Ethernet: [v4('192.168.0.40')],
      'Wi-Fi': [v4('192.168.1.149')],
      'Loopback Pseudo-Interface 1': [v4('127.0.0.1', true)],
    }, 'win32');
    expect(ranked.map((r) => r.name)).toEqual([
      'Wi-Fi', 'Local Area Connection* 10', 'Ethernet', 'vEthernet (WSL)',
    ]);
    expect(ranked[1]?.kind).toBe('hotspot');
  });

  it('puts Linux wireless first and container bridges last', () => {
    const ranked = rankInterfaces({
      docker0: [v4('172.17.0.1')],
      eth0: [v4('10.1.1.5')],
      wlp2s0: [v4('192.168.43.20')],
    }, 'linux');
    expect(ranked.map((r) => r.name)).toEqual(['wlp2s0', 'eth0', 'docker0']);
  });
});

describe('buildUrls', () => {
  it('builds the four copy-paste URLs for an address', () => {
    expect(buildUrls('192.168.1.208', 8080)).toEqual({
      dashboard: 'http://192.168.1.208:8080/',
      phone: 'http://192.168.1.208:8080/m',
      console: 'http://192.168.1.208:8080/console',
      connect: 'http://192.168.1.208:8080/connect',
    });
  });
});

describe('renderBanner', () => {
  const qr = (text: string): string => `[QR ${text}]`;
  const entries = [
    { name: 'en0', kind: 'wifi' as const, address: '192.168.1.208', ...buildUrls('192.168.1.208', 8080) },
    { name: 'bridge100', kind: 'hotspot' as const, address: '192.168.2.1', ...buildUrls('192.168.2.1', 8080) },
  ];

  it('prints every URL on its own line without box characters, then QR codes, localhost last', () => {
    const text = renderBanner({ entries, port: 8080, qr });
    const lines = text.split('\n');
    expect(text).toContain('Lumen');
    expect(lines.some((l) => /Dashboard\s+http:\/\/192\.168\.1\.208:8080\/$/.test(l))).toBe(true);
    expect(lines.some((l) => /Phone\s+http:\/\/192\.168\.2\.1:8080\/m$/.test(l))).toBe(true);
    expect(lines.some((l) => /Console\s+http:\/\/192\.168\.1\.208:8080\/console$/.test(l))).toBe(true);
    expect(lines.some((l) => /Connect screen\s+http:\/\/192\.168\.1\.208:8080\/connect$/.test(l))).toBe(true);
    expect(text).toContain('Share this address: 192.168.1.208:8080');
    expect(text).toContain('[QR http://192.168.1.208:8080/m]');
    expect(text).toContain('[QR http://192.168.1.208:8080/console]');
    expect(text).not.toContain('[QR http://192.168.2.1:8080/m]');
    expect(text).not.toMatch(/[│┃║┌┐└┘]/);
    const nonEmpty = lines.filter((l) => l.trim() !== '');
    expect(nonEmpty.findIndex((l) => l.includes('localhost:8080'))).toBeGreaterThan(
      nonEmpty.findIndex((l) => l.includes('[QR http://192.168.1.208:8080/console]')),
    );
  });

  it('explains what to do when no network is available', () => {
    const text = renderBanner({ entries: [], port: 8080, qr });
    expect(text).toMatch(/Wi-Fi or a phone hotspot/);
    expect(text).toContain('http://localhost:8080/');
  });

  it('adds a Windows Firewall hint after the URLs on win32 only', () => {
    const win = renderBanner({ entries, port: 8080, qr, platform: 'win32' });
    expect(win).toContain('allow Node.js on Public networks when Windows Firewall asks');
    const winLines = win.split('\n');
    const hintIdx = winLines.findIndex((l) => l.includes('Windows Firewall'));
    const lastUrlIdx = winLines.findIndex((l) => l.includes('Connect screen'));
    expect(hintIdx).toBeGreaterThan(lastUrlIdx);

    const mac = renderBanner({ entries, port: 8080, qr, platform: 'darwin' });
    expect(mac).not.toContain('Windows Firewall');

    const linux = renderBanner({ entries, port: 8080, qr, platform: 'linux' });
    expect(linux).not.toContain('Windows Firewall');
  });

  it('skips the Windows Firewall hint when there is no network to hint about', () => {
    const text = renderBanner({ entries: [], port: 8080, qr, platform: 'win32' });
    expect(text).not.toContain('Windows Firewall');
  });
});

describe('listenWithFallback', () => {
  it('moves to the next port when the first one is busy', async () => {
    const blocker = http.createServer();
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve));
    const busy = (blocker.address() as AddressInfo).port;
    const server = http.createServer();
    try {
      const port = await listenWithFallback(server, busy, 10, '127.0.0.1');
      expect(port).toBeGreaterThan(busy);
      expect(port).toBeLessThanOrEqual(busy + 10);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await new Promise<void>((resolve) => blocker.close(() => resolve()));
    }
  });
});
