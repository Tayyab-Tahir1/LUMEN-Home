// HTTP API shapes shared by the server and the web app (outside the frozen WebSocket contract).

export interface UrlEntry {
  /** OS interface name, e.g. en0, Wi-Fi, bridge100. */
  name: string;
  kind: 'wifi' | 'hotspot' | 'ethernet' | 'other' | 'vpn' | 'virtual';
  address: string;
  dashboard: string;
  phone: string;
  console: string;
  connect: string;
}

/** GET /api/urls — reachable addresses, best first. */
export interface UrlsResponse {
  port: number;
  primary: UrlEntry | null;
  urls: UrlEntry[];
}

/** GET /healthz */
export interface HealthResponse {
  ok: true;
  version: string;
  clients: number;
}
