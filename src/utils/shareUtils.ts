import { Song } from '../data/musicData';
import { SITE_URL } from '../lib/siteUrl';

// Reserved top-level path segments that must not be treated as slugs.
const RESERVED_SEGMENTS = new Set(['admin', 'c', '']);

// Generate a shareable link for a song. Prefers slug for short, readable URLs.
export const generateShareLink = (song: Song, _useShortFormat = true): string => {
  if (!song) return '';
  const key = (song as any).slug || song.id;
  return `${SITE_URL}/${encodeURIComponent(key)}`;
};

// Generate a shareable link for an album.
export const generateAlbumShareLink = (key: string): string => {
  return `${SITE_URL}/${encodeURIComponent(key)}`;
};

export const sharedTarget = (pathname: string, search: string) => {
  const segment = pathname.split('/').filter(Boolean)[0];
  if (segment && !RESERVED_SEGMENTS.has(segment)) {
    try { return { kind: 'either', key: decodeURIComponent(segment) }; }
    catch { return { kind: 'either', key: '' }; }
  }
  const params = new URLSearchParams(search);
  if (params.has('s')) return { kind: 'song', key: params.get('s') };
  if (params.has('a')) return { kind: 'album', key: params.get('a') };
  return null;
};

export const copyToClipboard = async (text: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    document.execCommand('copy');
    document.body.removeChild(textArea);
  }
};
