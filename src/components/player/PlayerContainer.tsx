import React, { useEffect, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { usePlayer } from '../../contexts/PlayerContext';
import { useArtistProfile } from '@/hooks/useArtistProfile';
import { hasJoinedMailingList, hasSeenMailingPrompt } from '@/lib/mailingPrompt';
import { sharedTarget } from '../../utils/shareUtils';
import PlayerCore from './PlayerCore';
import DialogsContainer from './DialogsContainerRefactored';

export default function PlayerContainer() {
  const { pathname, search } = useLocation();
  const { albums, loading, catalogError, currentSong, playerState, playSong, requestPlayback, openLibrary } = usePlayer();
  const { profile } = useArtistProfile();
  const selection = useMemo(() => {
    const target = sharedTarget(pathname, search);
    const songs = albums.flatMap(album => album.songs);
    if (!target) return { song: songs[0], home: true };
    const matches = (item: { slug?: string; id: string }) => !!target.key && (item.slug === target.key || item.id === target.key);
    // Song-first matches the existing song preview for ambiguous short URLs.
    const song = target.kind !== 'album' && songs.find(matches);
    if (song) return { song };
    const album = target.kind !== 'song' && albums.find(matches);
    return album ? { song: album.songs[0], album } : { unavailable: true };
  }, [albums, pathname, search]);
  const handled = useRef<typeof selection | null>(null);
  useEffect(() => {
    if (loading || catalogError || handled.current === selection) return;
    handled.current = selection;
    if (selection.song) playSong(selection.song, false);
    if (selection.album) openLibrary(true, selection.album.id);
  }, [loading, catalogError, selection, playSong, openLibrary]);
  const attemptedAutoplay = useRef(false);
  useEffect(() => {
    if (attemptedAutoplay.current || !('home' in selection && selection.home) ||
      !profile || !currentSong || currentSong.id !== selection.song?.id) return;
    attemptedAutoplay.current = true;
    // Never start audio behind a signup prompt or on a page somebody shared.
    if (profile.mailing_required ? !hasJoinedMailingList() : profile.mailing_modal_enabled && !hasSeenMailingPrompt()) return;
    if (!playerState.isPlaying && !playerState.hasStartedPlayback) requestPlayback(true);
  }, [profile, selection, currentSong, playerState.isPlaying, playerState.hasStartedPlayback, requestPlayback]);
  return <><PlayerCore unavailable={!!selection.unavailable} /><DialogsContainer sections={profile?.frontend_sections} /></>;
}
