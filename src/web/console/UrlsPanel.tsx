// Reachable URLs + a small QR, so the operator can point a phone at the app without leaving the console.
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import type { UrlsResponse } from '../../shared/api';
import { Panel } from './consoleUi';

const REFRESH_MS = 15_000;

export function UrlsPanel() {
  const [urls, setUrls] = useState<UrlsResponse | null>(null);
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = (): void => {
      fetch('/api/urls')
        .then((r) => (r.ok ? (r.json() as Promise<UrlsResponse>) : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then(async (data) => {
          if (!alive) return;
          setUrls(data);
          setQr(data.primary ? await QRCode.toDataURL(data.primary.phone, { margin: 1, width: 96 }) : null);
        })
        .catch(() => undefined);
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <Panel title="URLs">
      {!urls?.primary && <span className="text-console-ink-3">No network found</span>}
      {urls?.primary && (
        <div className="flex items-center gap-3">
          {qr && <img src={qr} alt="QR code for the phone app" width={72} height={72} className="rounded bg-white p-1" />}
          <ul className="font-mono text-console-ink-2">
            <li>Phone: {urls.primary.phone}</li>
            <li>Console: {urls.primary.console}</li>
            <li>Connect: {urls.primary.connect}</li>
          </ul>
        </div>
      )}
    </Panel>
  );
}
