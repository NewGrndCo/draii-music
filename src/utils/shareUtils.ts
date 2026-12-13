import { Album, Song } from '../data/musicData';
import { musicShareKey } from '../lib/musicShareTarget';
import { SITE_URL } from '../lib/siteUrl';

export { sharedTarget } from '../lib/musicShareTarget';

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
    document.execCommand('copy');
    document.body.removeChild(textArea);
  }
};
