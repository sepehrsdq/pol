/**
 * ICE configuration for Pol.
 *
 * The signaling server exposes GET /ice, which returns the STUN/TURN list it
 * wants clients to use. Deployments can add TURN credentials there without
 * rebuilding the client. VITE_ICE is kept as a build-time override for local
 * experiments.
 */

export interface IceConfig {
  servers: RTCIceServer[];
  hasTurn: boolean;
}

export const DEFAULT_STUN: RTCIceServer[] = [
  {
    urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'],
  },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Keep only entries that look like usable RTCIceServer objects. */
export function normalizeIceServers(value: unknown): RTCIceServer[] {
  if (!Array.isArray(value)) return [];

  const servers: RTCIceServer[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const { urls, username, credential } = entry;

    const validUrls =
      typeof urls === 'string'
        ? urls.trim().length > 0
        : Array.isArray(urls) && urls.some((item) => typeof item === 'string' && item.trim().length > 0);

    if (!validUrls) continue;

    const server: RTCIceServer = { urls: urls as string | string[] };
    if (typeof username === 'string' && username.length > 0) server.username = username;
    if (typeof credential === 'string' && credential.length > 0) server.credential = credential;
    servers.push(server);
  }
  return servers;
}

export function hasTurnServer(servers: RTCIceServer[]): boolean {
  return servers.some((server) => {
    const list = Array.isArray(server.urls) ? server.urls : [server.urls];
    return list.some((url) => typeof url === 'string' && /^turns?:/i.test(url.trim()));
  });
}

/** Parse the optional VITE_ICE JSON array, returning null when it is unusable. */
export function configuredIceServers(raw: unknown): RTCIceServer[] | null {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  try {
    const servers = normalizeIceServers(JSON.parse(raw));
    return servers.length > 0 ? servers : null;
  } catch {
    return null;
  }
}

/**
 * Hard deadline for the ICE list.
 *
 * Measured once, from one machine against the free hosting plan: the first
 * request after the server's cache expired took 2.78 s, the next ones
 * 0.5-0.8 s. The old 2.5 s cut that first request off, and a device that
 * falls back to plain STUN has no relay — which is exactly what two separate
 * networks need. With a deliberately slow 5.5 s list the transfer still
 * started 8.1 s after joining, inside the 20 s first-attempt window.
 */
export const ICE_TIMEOUT_MS = 6000;

/** Turn the WebSocket signaling URL into the HTTP(S) /ice URL. */
export function iceEndpoint(signalUrl: string): string {
  const base = typeof window === 'undefined' ? 'http://localhost/' : window.location.href;
  const url = new URL(signalUrl, base);
  url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:';
  url.pathname = '/ice';
  url.search = '';
  url.hash = '';
  return url.toString();
}

/**
 * Ask the signaling server for ICE servers. Falls back to public STUN when
 * the endpoint is missing, slow, or returns nothing usable. A missing TURN
 * server never blocks the transfer: direct and STUN paths still work.
 */
export async function loadIceServers(signalUrl: string, timeoutMs = ICE_TIMEOUT_MS): Promise<IceConfig> {
  const configured = configuredIceServers(import.meta.env.VITE_ICE);
  if (configured) return { servers: configured, hasTurn: hasTurnServer(configured) };

  const fallback: IceConfig = { servers: DEFAULT_STUN, hasTurn: false };
  // Browsers that predate AbortController (or in-app shells that ignore its
  // signal) would otherwise leave the caller waiting on "preparing the route"
  // for good. The abort is best-effort; the timer is the actual deadline.
  const controller = typeof AbortController === 'function' ? new AbortController() : null;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<IceConfig>((resolve) => {
    timer = setTimeout(() => {
      controller?.abort();
      resolve(fallback);
    }, timeoutMs);
  });

  const request = (async (): Promise<IceConfig> => {
    try {
      const response = await fetch(iceEndpoint(signalUrl), {
        ...(controller ? { signal: controller.signal } : {}),
        headers: { accept: 'application/json' },
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(`ice ${response.status}`);
      const body: unknown = await response.json();
      const servers = normalizeIceServers(isRecord(body) ? body.iceServers : null);
      if (servers.length > 0) return { servers, hasTurn: hasTurnServer(servers) };
    } catch {
      // Fall through to STUN: the transfer can still succeed on most networks.
    }
    return fallback;
  })();

  try {
    return await Promise.race([request, deadline]);
  } finally {
    clearTimeout(timer);
  }
}
