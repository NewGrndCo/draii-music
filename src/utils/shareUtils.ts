import { Album, Song } from '../data/musicData';
import { musicShareKey } from '../lib/musicShareTarget';
import { SITE_URL } from '../lib/siteUrl';

export { sharedTarget } from '../lib/musicShareTarget';

// The rich link preview already carries the title and artwork.
export const DEFAULT_MUSIC_SHARE_MESSAGE = 'Give this a listen when you get a chance.';
export const MUSIC_SHARE_MESSAGE_MAX = 240;
export const getMusicShareMessage = (message?: string | null): string => message?.trim() || DEFAULT_MUSIC_SHARE_MESSAGE;

// Distinguish recordings from projects even when their slugs are the same.
export const generateShareLink = (song: Song): string =>
  song ? `${SITE_URL}/track/${encodeURIComponent(musicShareKey(song.slug, song.id))}` : '';

export const generateAlbumShareLink = (album: Pick<Album, 'slug' | 'id'>): string =>
  `${SITE_URL}/release/${encodeURIComponent(musicShareKey(album.slug, album.id))}`;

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
    try {
      if (!document.execCommand('copy')) throw new Error('Clipboard is unavailable');
    } finally {
      textArea.remove();
    }
  }
};
