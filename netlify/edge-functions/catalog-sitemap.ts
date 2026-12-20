import type { Config } from '@netlify/edge-functions';
import { supabaseUrl, supabaseKey } from '../song-preview-config.ts';
import { musicShareKey } from '../../src/lib/musicShareTarget.ts';

const SITE = 'https://draiirynell.com';
type Song = { id: string; slug: string | null; hidden: boolean; release_date: string | null; file_path: string | null };
type Release = {
  id: string; slug: string | null; status: string; visibility: string; release_date: string | null;
  release_tracks: { hidden: boolean; song: Song | null }[] | null;
};

const released = (date: string | null, today: string) => !date ||
  (/^\d{4}-\d{2}-\d{2}/.test(date) && date.slice(0, 10) <= today);
const playable = (song: Song | null, today: string): song is Song =>
  !!song && song.hidden === false && !!song.file_path?.trim() && released(song.release_date, today);
const pathFor = (type: string, entry: { id: string; slug: string | null }) => {
  const key = musicShareKey(entry.slug, entry.id);
  return /^[a-zA-Z0-9_-]{1,180}$/.test(key) ? `/${type}/${key}` : null;
};

export function sitemapPaths(releases: Release[], today: string): string[] {
  const paths = new Set<string>(['/']);
  for (const release of releases) {
    if (release.status !== 'published' || release.visibility !== 'public' || !released(release.release_date, today)) continue;
    const tracks = (release.release_tracks ?? []).flatMap(({ hidden, song }) => hidden === false && playable(song, today) ? [song] : []);
    if (!tracks.length) continue;
    const path = pathFor('release', release);
    if (path) paths.add(path);
    for (const track of tracks) {
      const trackPath = pathFor('track', track);
      if (trackPath) paths.add(trackPath);
    }
  }
  return [...paths];
}

export default async (request: Request): Promise<Response | undefined> => {
  if (request.method !== 'GET' || !supabaseUrl || !supabaseKey) return;
  try {
    // Use only the website's publishable credentials. Do not broaden catalog visibility.
    const query = new URLSearchParams({
      select: 'id,slug,status,visibility,release_date,release_tracks(hidden,song:songs(id,slug,hidden,release_date,file_path))',
      status: 'eq.published',
      visibility: 'eq.public',
      order: 'id.asc',
    });
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    query.set('or', `(release_date.is.null,release_date.lte.${today})`);
    // Fail open to the static homepage sitemap if the catalog is unavailable.
    const releases: Release[] = [];
    const pageSize = 100;
    const signal = AbortSignal.timeout(7000);
    for (let offset = 0; offset < 10000; offset += pageSize) {
      query.set('limit', String(pageSize));
      query.set('offset', String(offset));
      const response = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/rest/v1/releases?${query}`, {
        headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` }, signal,
      });
      if (!response.ok) return;
      const page = await response.json() as Release[];
      if (!Array.isArray(page)) return;
      releases.push(...page);
      if (page.length < pageSize) break;
    }
    const body = sitemapPaths(releases, today)
      .map(path => `  <url><loc>${SITE}${path}</loc></url>`).join('\n');
    return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`, {
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=0', 'Netlify-CDN-Cache-Control': 'public, max-age=300' },
    });
  } catch {
    return;
  }
};

export const config: Config = { path: '/sitemap.xml', method: 'GET', onError: 'bypass' };
