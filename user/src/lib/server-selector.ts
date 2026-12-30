'use client';

/**
 * Multi-server selector & failover client (supports 1 to 4 configurable backend URLs).
 * - Pings all configured /health endpoints in parallel.
 * - Score = RTT (user -> server) + db_latency_ms (server -> TiDB).
 * - Hysteresis: switches only if new server is >30% faster AND >50ms lower.
 * - Checkout pin: NEVER switches server mid-checkout.
 */

const SELECTED_KEY = 'kf_active_api_server_v1';
const DEFAULT_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || 'https://khandani.onrender.com/api/v1'
).replace(/\/api\/v1\/?$/, '').replace(/\/+$/, '');

export function getConfiguredServers(): string[] {
  const raw = process.env.NEXT_PUBLIC_API_SERVERS || DEFAULT_BASE;
  return raw
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean)
    .slice(0, 4);
}

export interface ServerHealthProbe {
  url: string;
  ok: boolean;
  rttMs: number;
  dbMs: number;
  totalMs: number;
  instanceId?: string;
  version?: string;
}

let pinnedUrl: string | null = null;
let cachedBest: ServerHealthProbe | null = null;

export function pinServerForCheckout(url?: string): string {
  pinnedUrl = url || getActiveServerUrl();
  return pinnedUrl;
}

export function unpinServerAfterCheckout(): void {
  pinnedUrl = null;
}

export function getActiveServerUrl(): string {
  if (pinnedUrl) return pinnedUrl;
  const servers = getConfiguredServers();
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem(SELECTED_KEY);
      if (saved && servers.includes(saved)) return saved;
    } catch {
      // ignore
    }
  }
  return servers[0] || DEFAULT_BASE;
}

export async function pingServer(baseUrl: string, timeoutMs = 3500): Promise<ServerHealthProbe> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    const res = await fetch(`${baseUrl}/health`, {
      cache: 'no-store',
      signal: ctrl.signal,
    });
    const rttMs = Math.round(
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0
    );
    if (!res.ok) return { url: baseUrl, ok: false, rttMs, dbMs: 0, totalMs: Infinity };
    const data = (await res.json()) as {
      db_latency_ms?: number;
      instance_id?: string;
      version?: string;
    };
    const dbMs = typeof data.db_latency_ms === 'number' ? data.db_latency_ms : 0;
    return {
      url: baseUrl,
      ok: true,
      rttMs,
      dbMs,
      totalMs: rttMs + dbMs,
      instanceId: data.instance_id,
      version: data.version,
    };
  } catch {
    return { url: baseUrl, ok: false, rttMs: 0, dbMs: 0, totalMs: Infinity };
  } finally {
    clearTimeout(timer);
  }
}

export async function selectBestServer(): Promise<string> {
  // Never switch mid-checkout
  if (pinnedUrl) return pinnedUrl;

  const servers = getConfiguredServers();
  if (servers.length <= 1) return servers[0] || DEFAULT_BASE;

  const probes = await Promise.all(servers.map((u) => pingServer(u)));
  const alive = probes.filter((p) => p.ok).sort((a, b) => a.totalMs - b.totalMs);
  if (alive.length === 0) return getActiveServerUrl();

  const candidate = alive[0];

  // Apply hysteresis (>30% improvement AND >50ms lower) to avoid flapping
  if (cachedBest && cachedBest.ok && cachedBest.url !== candidate.url) {
    const curAlive = alive.find((p) => p.url === cachedBest!.url);
    if (curAlive) {
      const diff = curAlive.totalMs - candidate.totalMs;
      const pct = curAlive.totalMs > 0 ? diff / curAlive.totalMs : 0;
      if (!(pct > 0.3 && diff > 50)) {
        return curAlive.url;
      }
    }
  }

  cachedBest = candidate;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(SELECTED_KEY, candidate.url);
    } catch {
      // ignore
    }
  }
  return candidate.url;
}
