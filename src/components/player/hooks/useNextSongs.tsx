import { useMemo } from 'react';
import { Album, Song } from '../../../data/musicData';

export const useNextSongs = (currentSong: Song | null, albums: Album[], playHistory: string[]) => {
  const nextSongs = useMemo(() => {
    if (!currentSong) return [];
    const release = albums.find(album => album.songs.includes(currentSong));
    const tracks = release?.songs ?? [];
    const index = tracks.indexOf(currentSong);
    const ordered = [...tracks.slice(index + 1), ...tracks.slice(0, index), ...albums.flatMap(album => album.songs)];
    const seen = new Set([currentSong.id, ...playHistory]);
    return ordered.filter(song => {
      if (seen.has(song.id)) return false;
      seen.add(song.id);
      return true;
    });
  }, [currentSong, albums, playHistory]);
  return { nextSongs };
};
