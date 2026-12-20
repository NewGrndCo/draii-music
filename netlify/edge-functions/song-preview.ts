import type { Config, Context } from '@netlify/edge-functions';
import { supabaseUrl, supabaseKey } from '../song-preview-config.ts';
import { musicShareKey, sharedTarget } from '../../src/lib/musicShareTarget.ts';

type Song = { id: string; slug?: string | null; title: string; artist: string; thumbnail_path: string | null; hidden: boolean; file_path: string | null };
type ReleaseCover = { cover_path: string | null; visibility: string; status: string; sort_order: number };
type ReleaseTrack = { track_number: number; disc_number: number; hidden: boolean; song: Song | null };
type Release = ReleaseCover & { id?: string; slug?: string | null; title: string; primary_artist: string; release_tracks: ReleaseTrack[] };
type Preview = { key: string; title: string; description: string; image: string | null; type: 'music.song' | 'music.album' };

const SITE = 'https://draiirynell.com';
const DEFAULT_SITE_IMAGE = `${SITE}/lovable-uploads/5ae7ab3a-8c2b-4cbe-9d1d-322b4912ca63.png`;

const escapeAttribute = (value: string) => value.replace(/[&"'<>]/g, (char) => ({
  '&': '&amp;', '"': '&quot;', "'": '&#39;', '<': '&lt;', '>': '&gt;',
}[char] || char));

const coverUrl = (path: string | null | undefined, base: string): string | null => {
  if (!path) return null;
  if (path.startsWith('https://')) return path;
  if (path.startsWith('/lovable-uploads/')) return new URL(path, SITE).href;
  if (!['covers/', 'defaults/', 'release-covers/'].some((prefix) => path.startsWith(prefix))) return null;
  const parts = path.split('/');
  if (parts.some((part) => part === '..' || part === '.')) return null;
  return `${base}/storage/v1/object/public/song-art/${parts.map(encodeURIComponent).join('/')}`;
};

const keyFilter = (key: string): Record<string, string> =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key)
    ? { or: `(slug.eq.${key},id.eq.${key})` }
    : { slug: `eq.${key}` };

const isPlayable = (song: Song | null): song is Song =>
  !!song && song.hidden === false && !!song.file_path?.trim();

export default async (request: Request, context: Context) => {
  const url = new URL(request.url);
  const target = sharedTarget(url.pathname, url.search);
  if (request.method !== 'GET' || !target?.key) return;

  const base = (Netlify.env.get('SONG_PREVIEW_SUPABASE_URL') || supabaseUrl)?.replace(/\/+$/, '');
  const key = Netlify.env.get('SONG_PREVIEW_SUPABASE_KEY') || supabaseKey;
  if (!base || !key) return;

  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  const fetchRows = async <T>(table: string, params: Record<string, string>): Promise<T[]> => {
    try {
      const response = await fetch(`${base}/rest/v1/${table}?${new URLSearchParams(params)}`, {
        headers,
        signal: AbortSignal.timeout(2500),
      });
      if (!response.ok) return [];
      return await response.json() as T[];
    } catch { return []; }
  };

  const lookupSong = async (): Promise<Preview | null> => {
    const [song] = await fetchRows<Song>('songs', {
      ...keyFilter(target.key), select: 'id,slug,title,artist,thumbnail_path,hidden,file_path', hidden: 'eq.false', limit: '1',
    });
    if (!isPlayable(song ?? null)) return null;

    let image = coverUrl(song.thumbnail_path, base);
    if (!image) {
      const rows = await fetchRows<{ release: ReleaseCover | null }>('release_tracks', {
        select: 'release:releases(cover_path,visibility,status,sort_order)',
        song_id: `eq.${song.id}`, hidden: 'eq.false', limit: '50',
      });
      image = rows.flatMap(({ release }) => release?.visibility === 'public' && release.status === 'published' ? [release] : [])
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((release) => coverUrl(release.cover_path, base)).find(Boolean) ?? null;
    }
    return { key: musicShareKey(song.slug, song.id || target.key), title: `${song.title} — ${song.artist}`, description: `Listen to ${song.title} by ${song.artist} on Draii Rynell.`, image, type: 'music.song' };
  };

  const lookupRelease = async (): Promise<Preview | null> => {
    const [release] = await fetchRows<Release>('releases', {
      ...keyFilter(target.key),
      select: 'id,slug,title,primary_artist,cover_path,visibility,status,sort_order,release_tracks(track_number,disc_number,hidden,song:songs(id,title,artist,thumbnail_path,hidden,file_path))',
      visibility: 'eq.public', status: 'eq.published', limit: '1',
    });
    if (!release || release.visibility !== 'public' || release.status !== 'published') return null;
    const playable = (release.release_tracks ?? []).filter((track) => track.hidden === false && isPlayable(track.song))
      .sort((a, b) => a.disc_number - b.disc_number || a.track_number - b.track_number);
    if (!playable.length) return null;

    const artist = release.primary_artist || playable[0].song?.artist || 'Draii Rynell';
    return {
      key: musicShareKey(release.slug, release.id || target.key),
      title: `${release.title} — ${artist}`,
      description: `Listen to ${release.title} by ${artist} on Draii Rynell.`,
      image: coverUrl(release.cover_path, base) ?? playable.map((track) => coverUrl(track.song?.thumbnail_path, base)).find(Boolean) ?? null,
      type: 'music.album',
    };
  };

  // Legacy short URLs retain their song-first behavior when a slug overlaps.
  const preview = (target.kind !== 'album' ? await lookupSong() : null) ??
    (target.kind !== 'song' ? await lookupRelease() : null);
  if (!preview) return;

  let imageUrl = preview.image;
  if (!imageUrl) {
    const [profile] = await fetchRows<{ default_cover_url: string | null }>('artist_profile', {
      select: 'default_cover_url', limit: '1',
    });
    imageUrl = coverUrl(profile?.default_cover_url, base) ?? DEFAULT_SITE_IMAGE;
  }

  const response = await context.next();
  if (!response.ok || !(response.headers.get('content-type') || '').includes('text/html')) return response;
  let html = await response.text();
  const title = escapeAttribute(`${preview.title} | Draii Rynell`);
  const description = escapeAttribute(preview.description);
  const image = escapeAttribute(imageUrl);
  const canonicalPath = `/${preview.type === 'music.song' ? 'track' : 'release'}/${encodeURIComponent(preview.key)}`;
  const canonicalUrl = escapeAttribute(SITE + canonicalPath);
  html = html.replace(/<meta\s+(?:property="og:(?:image(?::[\w]+)?|title|description|url|type)"|name="twitter:(?:image(?::[\w]+)?|title|description|card)|name="description")[^>]*>\s*/gi, '');
  html = html.replace(/<link\s+rel="canonical"[^>]*>\s*/gi, '');
  html = html.replace(/<script\s+type="application\/ld\+json" id="website-structured-data">[\s\S]*?<\/script>/i, '');
  html = html.replace(/<main id="initial-artist-content"([^>]*)>[\s\S]*?<\/main>/i,
    (_match, attributes) => `<main id="initial-artist-content"${attributes}><h1>${escapeAttribute(preview.title)}</h1><p>${description}</p><noscript><p>Enable JavaScript to use the music player.</p></noscript></main>`);
  html = html.replace(/<title>[^<]*<\/title>/i, () => `<title>${title}</title>`);
  html = html.replace(/<\/head>/i, () => `<link rel="canonical" href="${canonicalUrl}" />
<meta name="description" content="${description}" />
<meta property="og:type" content="${preview.type}" />
<meta property="og:url" content="${canonicalUrl}" />
<meta property="og:title" content="${title}" />
<meta property="og:description" content="${description}" />
<meta property="og:image" content="${image}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${title}" />
<meta name="twitter:description" content="${description}" />
<meta name="twitter:image" content="${image}" />
</head>`);
  const result = new Response(html, { status: response.status, headers: response.headers });
  for (const header of ['content-length', 'content-encoding', 'etag']) result.headers.delete(header);
  // Avoid CDN reuse of HTML between distinct legacy /?a= and /?s= queries.
  result.headers.set('Netlify-CDN-Cache-Control', 'no-store');
  result.headers.set('Cache-Control', 'public, max-age=300');
  return result;
};

export const config: Config = {
  path: ['/', '/:slug', '/track/:slug', '/release/:slug'],
  method: 'GET',
  onError: 'bypass',
};
