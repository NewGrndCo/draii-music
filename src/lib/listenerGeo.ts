export const LISTENER_GEO_KEY = 'live-presence-geo-v1';

type Geo = { country?: string; region?: string; city?: string; latitude?: number; longitude?: number };
let lookup: Promise<Geo> | undefined;

function normalize(value: unknown): Geo {
  if (!value || typeof value !== 'object') return {};
  const row = value as Record<string, unknown>;
  const label = (v: unknown) => typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : undefined;
  const coordinate = (v: unknown, max: number) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max ? v : undefined;
  return {
    country: label(row.country_name) ?? label(row.country),
    region: label(row.region),
    city: label(row.city),
    latitude: coordinate(row.latitude, 90),
    longitude: coordinate(row.longitude, 180),
  };
}

export function cachedListenerGeo(): Geo {
  try { return normalize(JSON.parse(sessionStorage.getItem(LISTENER_GEO_KEY) ?? 'null')); }
  catch { return {}; }
}

// Presence and listen logging share one bounded request. Missing geo must not block a listen.
export function getListenerGeo(): Promise<Geo> {
  const cached = cachedListenerGeo();
  if (cached.latitude !== undefined && cached.longitude !== undefined) return Promise.resolve(cached);
  if (lookup) return lookup;
  lookup = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);
    try {
      const response = await fetch('https://ipapi.co/json/', { signal: controller.signal });
      if (!response.ok) return cached;
      const fetched = normalize(await response.json());
      const geo = {
        country: fetched.country ?? cached.country,
        region: fetched.region ?? cached.region,
        city: fetched.city ?? cached.city,
        latitude: fetched.latitude ?? cached.latitude,
        longitude: fetched.longitude ?? cached.longitude,
      };
      try { sessionStorage.setItem(LISTENER_GEO_KEY, JSON.stringify(geo)); } catch { /* optional cache */ }
      return geo;
    } catch {
      return cached;
    } finally {
      clearTimeout(timeout);
    }
  })();
  return lookup;
}
