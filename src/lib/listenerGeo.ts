export const LISTENER_GEO_KEY = 'live-presence-geo-v2';

type Geo = { country?: string; region?: string; city?: string; latitude?: number; longitude?: number };
let lookup: Promise<Geo> | undefined;
let memory: { geo: Geo; expires: number } | undefined;
const TTL = 5 * 60 * 1000;

export function normalizeListenerGeo(value: unknown): Geo {
  if (!value || typeof value !== 'object') return {};
  const row = value as Record<string, unknown>;
  const label = (v: unknown) => typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : undefined;
  const coordinate = (v: unknown, max: number) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max ? v : undefined;
  return {
    country: label(row.country), region: label(row.region), city: label(row.city),
    latitude: coordinate(row.latitude, 90), longitude: coordinate(row.longitude, 180),
  };
}

export function cachedListenerGeo(): Geo {
  if (memory && memory.expires > Date.now()) return memory.geo;
  try {
    const entry = JSON.parse(sessionStorage.getItem(LISTENER_GEO_KEY) ?? 'null');
    if (entry?.expires > Date.now()) return normalizeListenerGeo(entry.geo);
  } catch { /* storage is optional */ }
  return {};
}

// Same-origin Netlify edge lookup uses the incoming request, not a downstream
// proxy IP. Never guess a location when the lookup is missing or unavailable.
export function getListenerGeo(): Promise<Geo> {
  const cached = cachedListenerGeo();
  if (cached.country || cached.region || cached.city) return Promise.resolve(cached);
  if (lookup) return lookup;
  lookup = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch('/api/listener-geo', {
        signal: controller.signal, cache: 'no-store', headers: { Accept: 'application/json' },
      });
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return {};
      const geo = normalizeListenerGeo(await response.json());
      if (geo.country || geo.region || geo.city) {
        memory = { geo, expires: Date.now() + TTL };
        try { sessionStorage.setItem(LISTENER_GEO_KEY, JSON.stringify(memory)); } catch { /* optional cache */ }
      }
      return geo;
    } catch {
      return {};
    } finally {
      clearTimeout(timeout);
    }
  })().finally(() => { lookup = undefined; });
  return lookup;
}
