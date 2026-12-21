import { SITE_URL } from './siteUrl';
import { captureDashboardQrSource } from './dashboardQr';

export type HomepageSectionMode = 'next_up' | 'instagram';
export type VisitSource = 'instagram_referrer' | 'instagram_tag' | 'dashboard_qr' | 'unattributed';
type HomepageEvent =
  | { event: 'visit' }
  | { event: 'impression'; mode: HomepageSectionMode }
  | { event: 'selection'; mode: HomepageSectionMode; songId: string }
  | { event: 'start'; mode?: HomepageSectionMode; songId: string; playId: string }
  | { event: 'duration'; mode?: HomepageSectionMode; songId: string; playId: string; seconds: number };

const SESSION_KEY = 'artistnode-homepage-analytics-v1';
type Visit = { sessionId: string; source: VisitSource; lastSeen: number };
const TIMEOUT_MS = 30 * 60 * 1000;
let visit: Visit | undefined;
const pending = new Set<string>();

export function classifyHomepageSource(search: string, referrer: string, qr?: string): VisitSource {
  if (qr === 'dashboard_qr') return 'dashboard_qr';
  try {
    const url = new URL(referrer);
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    if ((url.protocol === 'http:' || url.protocol === 'https:') &&
      (host === 'instagram.com' || host.endsWith('.instagram.com'))) return 'instagram_referrer';
  } catch { /* a browser may omit the referrer */ }
  const tag = new URLSearchParams(search).get('utm_source')?.trim().toLowerCase();
  return tag === 'instagram' ? 'instagram_tag' : 'unattributed';
}

function getVisit() {
  if (!visit) {
    try { visit = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null') || undefined; } catch { /* optional storage */ }
  }
  const now = Date.now();
  if (!visit || !visit.sessionId || now < visit.lastSeen || now - visit.lastSeen > TIMEOUT_MS) {
    visit = {
      sessionId: crypto.randomUUID(),
      source: classifyHomepageSource(location.search, document.referrer, captureDashboardQrSource(location.search)),
      lastSeen: now,
    };
    pending.clear();
  }
  visit.lastSeen = now;
  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(visit)); } catch { /* optional storage */ }
  return visit;
}

// Explicitly opt preview sites out, including apps pointed at the production project's public catalog.
export function trackHomepage(input: HomepageEvent): void {
  if (typeof window === 'undefined' || location.origin !== SITE_URL || typeof crypto.randomUUID !== 'function') return;
  const base = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!base || !key) return;
  const { sessionId, source } = getVisit();
  const onceKey = input.event === 'visit' ? 'visit' : input.event === 'impression' ? 'impression:' + input.mode : null;
  if (onceKey && pending.has(onceKey)) return;
  if (onceKey) pending.add(onceKey);
  const eventId = input.event === 'selection' ? crypto.randomUUID() : undefined;
  const keepalive = input.event !== 'selection' && input.event !== 'impression';
  void fetch(base + '/functions/v1/homepage-analytics', {
    method: 'POST', keepalive, headers: { 'Content-Type': 'application/json', apikey: key },
    body: JSON.stringify({ ...input, sessionId, source, eventId }),
  }).then((res) => {
    if (!res.ok && onceKey && visit?.sessionId === sessionId) pending.delete(onceKey);
  }).catch(() => { if (onceKey && visit?.sessionId === sessionId) pending.delete(onceKey); });
}
