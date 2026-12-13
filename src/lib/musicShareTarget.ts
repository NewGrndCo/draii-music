export type MusicShareTarget = { kind: 'song' | 'album' | 'either'; key: string };

const SHARE_KEY = /^[a-zA-Z0-9_-]{1,180}$/;
const RESERVED_SEGMENTS = new Set(['admin', 'c']);

export const musicShareKey = (slug: string | null | undefined, id: string) =>
  slug && SHARE_KEY.test(slug) ? slug : id;

const readSegment = (part: string): string => {
  try { return decodeURIComponent(part); }
  catch { return ''; }
};

export const sharedTarget = (pathname: string, search: string): MusicShareTarget | null => {
  const parts = pathname.split('/').filter(Boolean);
  const [section, slug] = parts.map(readSegment);
  if (parts.length === 2 && (section === 'track' || section === 'release')) {
    return { kind: section === 'track' ? 'song' : 'album', key: SHARE_KEY.test(slug) ? slug : '' };
  }
  if (parts.length === 1 && !RESERVED_SEGMENTS.has(section)) {
    return { kind: 'either', key: SHARE_KEY.test(section) ? section : '' };
  }
  if (parts.length) return null;
  const params = new URLSearchParams(search);
  for (const [param, kind] of [['s', 'song'], ['a', 'album']] as const) {
    const key = params.get(param);
    if (key !== null) return { kind, key: SHARE_KEY.test(key) ? key : '' };
  }
  return null;
};
