import React from 'react';
import { usePlayer } from '../../contexts/PlayerContext';
import SongInfo from './SongInfo';
import ProgressBar from './ProgressBar';
import PlayerControls from './PlayerControls';
import ActionButtons from './ActionButtons';
import VolumeControl from './VolumeControl';
import NextUpSongs, { MusicLibraryButton } from './NextUpSongs';
import UpcomingEvents from './UpcomingEvents';
import UpcomingMerch from './UpcomingMerch';
import RecentlyPlayed from './RecentlyPlayed';
import ArtistAbout from './ArtistAbout';
import TrendingSongs from './TrendingSongs';
import { useArtistProfile } from '@/hooks/useArtistProfile';
import { useLivePresence } from '@/hooks/useLivePresence';
import { useLocation } from 'react-router-dom';
import { trackHomepage } from '@/lib/homepageAnalytics';
import type { HomepageMusicMode } from '@/hooks/useHomepageMusic';
import { playbackStatus } from '@/lib/livePlayback';

const PlayerContentView: React.FC<{ unavailable: boolean }> = ({ unavailable }) => {
  const {
    currentSong, loading, catalogError, retryCatalog, playSong, playerState, playCount, likesCount, liked,
    heartAnimation, horizontalMode, nextSongs, recentSongs,
    formatTime, toggleLike, togglePlayPause,
    toggleRepeat, playNextSong, playPreviousSong, skipForward,
    skipBackward, seekTo, handleVolumeChange, toggleLayout,
    handleSelectSong, openLibrary, albums, homepageMusicMode, homepageMusicConfirmed, instagramSongs, selectHomepageSong
  } = usePlayer();

  const { profile } = useArtistProfile();
  const isHomepage = useLocation().pathname === '/';
  const impression = React.useCallback((mode: HomepageMusicMode) => trackHomepage({ event: 'impression', mode }), []);
  const allSongs = React.useMemo(() => albums.flatMap((a) => a.songs || []), [albums]);
  // Track this listener as live for the admin dashboard, including now-playing
  useLivePresence(!!currentSong, currentSong ? {
    songId: currentSong.id,
    songTitle: currentSong.title,
    songArtist: currentSong.artist,
    coverArt: currentSong.coverArt,
    isPlaying: playbackStatus(playerState) === 'playing',
    playbackState: playbackStatus(playerState),
    position: playerState.currentTime,
    duration: playerState.duration,
  } : undefined);

  if (!currentSong) {
    return <div className="space-y-3 text-center p-4 text-white">
      <p role="status">{loading ? 'Loading music…' : catalogError ? 'The music catalog could not be loaded.' :
        unavailable ? 'This shared link is unavailable.' : 'No recordings are available yet.'}</p>
      {catalogError && <button className="underline" onClick={retryCatalog}>Retry catalog</button>}
      {!loading && !catalogError && unavailable && <a className="underline" href="/">Back to catalog</a>}
    </div>;
  }

  const rawOrder = profile?.frontend_sections?.length
    ? profile.frontend_sections
    : ['trending', 'next_up', 'events', 'merch', 'about'];
  // Filter out sections explicitly hidden via "!" prefix in settings.
  const order = [...new Set(rawOrder.filter((k) => !k.startsWith('!')))];
  const showMusicLibrary = () => openLibrary(true);

  const renderSection = (key: string) => {
    switch (key) {
      case 'trending':
        return <TrendingSongs key="trending" songs={allSongs} onSelectSong={handleSelectSong} />;
      case 'next_up':
        return (
          <React.Fragment key="next_up">
            <NextUpSongs
              mode={isHomepage ? homepageMusicMode : 'next_up'}
              nextSongs={isHomepage && homepageMusicMode === 'instagram' ? instagramSongs : nextSongs}
              onSelectSong={isHomepage ? (song) => selectHomepageSong(song, homepageMusicMode) : handleSelectSong}
              onImpression={isHomepage && homepageMusicConfirmed ? impression : undefined}
              horizontalMode={horizontalMode}
              openLibrary={showMusicLibrary}
            />
            <RecentlyPlayed songs={recentSongs} onSelectSong={handleSelectSong} />
          </React.Fragment>
        );
      case 'events':
        return <UpcomingEvents key="events" />;
      case 'merch':
        return <UpcomingMerch key="merch" />;
      case 'about':
        return <ArtistAbout key="about" />;
      default:
        return null;
    }
  };

  return (
    <div className="space-y-4 player-content-stack">
      <SongInfo
        currentSong={currentSong}
        playCount={playCount}
        likesCount={likesCount}
        liked={liked}
        heartAnimation={heartAnimation}
        onToggleLike={toggleLike}
        isPlaying={playerState.isPlaying}
        formatTime={formatTime}
        duration={playerState.duration}
      />

      <ActionButtons
        liked={liked}
        heartAnimation={heartAnimation}
        toggleLike={toggleLike}
        playCount={playCount}
        likesCount={likesCount}
      />

      {playerState.playbackError && <div role="alert" className="flex flex-wrap justify-center gap-3 rounded-xl bg-white/10 p-3 text-sm text-white">
        <span>This track could not be played.</span>
        <button className="underline" onClick={() => playSong(currentSong)}>Retry</button>
        {albums.some(album => album.songs.some(song => song.id !== currentSong.id)) && <button className="underline" onClick={playNextSong}>Next</button>}
      </div>}
      {!playerState.playbackError && !playerState.isReady && <p role="status" className="text-center text-xs text-white/70">{playerState.isPlaying ? 'Buffering audio…' : 'Loading audio…'}</p>}
      <ProgressBar
        currentTime={playerState.currentTime}
        duration={playerState.duration}
        formatTime={formatTime}
        onChange={seekTo}
        animate={playerState.hasStartedPlayback && playerState.isPlaying && playerState.isReady && !playerState.playbackError}
      />

      <PlayerControls
        currentSong={currentSong}
        playerState={playerState}
        togglePlayPause={togglePlayPause}
        toggleRepeat={toggleRepeat}
        playNextSong={playNextSong}
        playPreviousSong={playPreviousSong}
        skipForward={skipForward}
        skipBackward={skipBackward}
      />

      <VolumeControl toggleLayout={toggleLayout} />

      {!order.includes('next_up') && <div className="flex justify-end"><MusicLibraryButton onOpen={showMusicLibrary} /></div>}
      {order.map(renderSection)}
    </div>
  );
};

export default React.memo(PlayerContentView);
