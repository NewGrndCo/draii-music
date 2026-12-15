import type { Album, Song } from '@/data/musicData';

export function chooseFirstTrack(albums: Album[], previous = '', random = Math.random): Song | undefined {
  const tracks = [...new Map(albums.flatMap(album => album.songs)
    .filter(track => track.audioSrc?.trim()).map(track => [track.id, track])).values()];
  const eligible = tracks.length > 1 ? tracks.filter(track => track.id !== previous) : tracks;
  return eligible[Math.floor(random() * eligible.length)];
}
