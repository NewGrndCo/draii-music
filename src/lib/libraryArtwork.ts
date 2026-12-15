import type { Album } from '@/data/musicData';

const PROJECT_TYPES = new Set(['album', 'ep', 'compilation', 'collaboration', 'mixtape']);

export const isLibraryProject = (album: Album) =>
  album.id !== 'singles-pool' && album.songs.length > 0
    && PROJECT_TYPES.has((album.type || album.songs[0]?.category || '').toLowerCase());

export function canWarmLibrary() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !connection?.saveData && connection?.effectiveType !== 'slow-2g' && connection?.effectiveType !== '2g';
}
