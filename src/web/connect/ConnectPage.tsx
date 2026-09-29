// Projector connect screen (/connect): reachable URLs from /api/urls + a QR code for the phone app only.
// 1280×720 friendly, light brand skin, auto-refreshes so a URL change never strands the room.
// Security: this page is shown to the whole audience, so it must never expose the operator console's QR or
// URL — anyone scanning it could start or stop outages mid-pitch. The console URL stays in the terminal
// banner and the console's own /console URLs panel (operator-only).
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import type { UrlsResponse } from '../../shared/api';
import { LumenMark } from '../app/brand/LumenMark';

const REFRESH_MS = 10_000;

interface Codes {
  phone: string;
}

function QrCard({ title, hint, url, code }: { title: string; hint: string; url: string; code: string }) {
  return (
    <figure className="flex flex-col items-center gap-4 rounded-2xl border border-line bg-surface px-8 py-7 shadow-sm">
      <div className="flex flex-col items-center gap-1 text-center">
        <span className="text-h2 font-semibold">{title}</span>
        <span className="text-small text-ink-2">{hint}</span>
      </div>
      <img src={code} alt={`QR code for ${title.toLowerCase()}`} width={260} height={260} className="rounded-lg" />
      <figcaption className="font-mono text-h3 tracking-tight">{url}</figcaption>
    </figure>
  );
}

export function ConnectPage() {
  const [urls, setUrls] = useState<UrlsResponse | null>(null);
  const [codes, setCodes] = useState<Codes | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = (): void => {
      fetch('/api/urls')
        .then((r) => (r.ok ? (r.json() as Promise<UrlsResponse>) : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then(async (data) => {
          const primary = data.primary;
          const qr = primary ? { phone: await QRCode.toDataURL(primary.phone, { margin: 1, width: 520 }) } : null;
          if (!alive) return;
          setUrls(data);
          setCodes(qr);
          setError(null);
        })
        .catch(() => {
          if (alive) setError('Could not reach Lumen. Is the server still running?');
        });
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  const primary = urls?.primary ?? null;
  return (
    <main
      data-testid="connect-page"
      className="relative flex min-h-dvh flex-col items-center gap-10 overflow-hidden bg-bg px-10 py-12 text-ink"
      style={{ background: 'radial-gradient(ellipse 80% 60% at 50% -10%, color-mix(in srgb, var(--color-primary) 10%, transparent), transparent), var(--color-bg)' }}
    >
      <header className="flex flex-col items-center gap-3 text-center">
        <LumenMark size={44} ink="#1D1A17" />
        <h1 className="text-hero font-semibold leading-none tracking-tight">Scan to open Lumen Home</h1>
        <p className="text-h3 font-normal text-ink-2">on your phone — everyone in the room sees the same live house</p>
      </header>
      {error && <p className="text-crit">{error}</p>}
      {!primary && urls && <p className="text-h3">No network found. Connect this computer to Wi-Fi or a phone hotspot.</p>}
      {primary && codes && (
        <QrCard title="Your phone" hint="the household dashboard" url={primary.phone} code={codes.phone} />
      )}
      {urls && urls.urls.length > 1 && (
        <ul className="flex flex-wrap justify-center gap-x-6 gap-y-1 font-mono text-small text-ink-2">
          {urls.urls.slice(1).map((u) => (
            <li key={`${u.name}-${u.address}`}>
              {u.name}: {u.phone}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
