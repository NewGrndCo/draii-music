
import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { Toaster } from './components/ui/sonner';
import { PlayerProvider, usePlayer } from './contexts/PlayerContext';
import { useIsMobile } from './hooks/use-mobile';
import { AnimationProvider } from './hooks/useAnimationContext';
import ErrorBoundary from './components/shared/ErrorBoundary';
import AppBackground from './components/shared/AppBackground';
import MusicPlayer from './components/MusicPlayer';
import AdminGuard from './components/AdminGuard';

const Admin = lazy(() => import('./pages/Admin'));
const MailingListModal = lazy(() => import('./components/MailingListModal'));
const NotFound = lazy(() => import('./pages/NotFound'));
const CampaignRedirect = lazy(() => import('./pages/CampaignRedirect'));

const PublicPlayer = () => {
  const { currentSong } = usePlayer();
  const isMobile = useIsMobile();

  return (
    <AppBackground currentSong={currentSong}>
      <Suspense fallback={null}><MailingListModal /></Suspense>

      <Suspense fallback={
        <div className="relative z-10 bg-black min-h-screen min-w-full flex items-center justify-center">
          <div className="text-white">Loading...</div>
        </div>
      }>
        <main className="relative z-10 w-full h-full flex items-center justify-center">
          <div className="w-full max-w-6xl py-0 px-0 my-0">
            <MusicPlayer />
          </div>
        </main>
      </Suspense>

      <Toaster position={isMobile ? "bottom-center" : "bottom-right"} />
    </AppBackground>
  );

};

const PlayerRoute = () => {
  const { pathname, search } = useLocation();
  return <PlayerProvider key={pathname + search}><PublicPlayer /></PlayerProvider>;
};

const App = () => {
  return (
    <ErrorBoundary>
      <AnimationProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/admin" element={
              <Suspense fallback={<div className="min-h-screen bg-black" />}>
                <AdminGuard><Admin /></AdminGuard>
              </Suspense>
            } />
            <Route path="/c/:code" element={
              <Suspense fallback={<div className="min-h-screen bg-black" />}>
                <CampaignRedirect />
              </Suspense>
            } />
            <Route path="/" element={<PlayerRoute />} />
            <Route path="/track/:slug" element={<PlayerRoute />} />
            <Route path="/release/:slug" element={<PlayerRoute />} />
            <Route path="/:slug" element={<PlayerRoute />} />
            <Route path="*" element={
              <Suspense fallback={<div className="min-h-screen bg-black" />}>
                <NotFound />
              </Suspense>
            } />
          </Routes>
        </BrowserRouter>
      </AnimationProvider>
    </ErrorBoundary>
  );
};

export default App;
