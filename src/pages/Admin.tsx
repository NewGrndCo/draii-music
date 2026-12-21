import React, { useState, lazy, Suspense } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import AdminLayout from '@/admin/AdminLayout';

const Dashboard   = lazy(() => import('@/admin/modules/Dashboard'));
const Songs       = lazy(() => import('@/admin/modules/Songs'));
const Releases    = lazy(() => import('@/admin/modules/Releases'));
const Artists     = lazy(() => import('@/admin/modules/Artists'));
const Genres      = lazy(() => import('@/admin/modules/Genres'));
const Analytics   = lazy(() => import('@/admin/modules/Analytics'));
const Events      = lazy(() => import('@/admin/modules/Events'));
const Merch       = lazy(() => import('@/admin/modules/Merch'));
const Settings    = lazy(() => import('@/admin/modules/Settings'));
const MailingList = lazy(() => import('@/admin/modules/MailingList'));
const Revenue     = lazy(() => import('@/admin/modules/Revenue'));
const Advertising = lazy(() => import('@/admin/modules/Advertising'));
const AdAnalytics = lazy(() => import('@/admin/modules/AdvertisementAnalytics'));
const Campaigns   = lazy(() => import('@/admin/modules/Campaigns'));
const Visualizer  = lazy(() => import('@/admin/modules/VisualizerStudio'));

const Fallback = () => (
  <div className="flex items-center justify-center py-20 text-muted-foreground text-sm">
    Loading…
  </div>
);

const Admin: React.FC = () => {
  const [tab, setTab] = useState<string>('dashboard');

  const [musicVisited, setMusicVisited] = useState(false);
  const [musicTab, setMusicTab] = useState('songs');
  const [releasesVisited, setReleasesVisited] = useState(false);

  return (
    <AdminLayout active={tab} onChange={(next) => {
      if (next === 'music') setMusicVisited(true);
      setTab(next);
    }}>
      <Suspense fallback={<Fallback />}>
        {tab === 'dashboard'  && <Dashboard />}
        {musicVisited && (
          <div hidden={tab !== 'music'}>
            <Tabs value={musicTab} onValueChange={(next) => {
              if (next === 'releases') setReleasesVisited(true);
              setMusicTab(next);
            }}>
              <TabsList aria-label="Music catalog" className="h-auto gap-1 rounded-xl border border-white/10 !bg-[#211b30] p-1">
                {['Songs', 'Releases'].map((label) => (
                  <TabsTrigger key={label} value={label.toLowerCase()} className="rounded-lg px-5 data-[state=active]:bg-purple-400/20">
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
              <TabsContent value="songs" forceMount className="mt-3 data-[state=inactive]:hidden">
                <Suspense fallback={<Fallback />}><Songs active={tab === 'music' && musicTab === 'songs'} /></Suspense>
              </TabsContent>
              <TabsContent value="releases" forceMount className="mt-3 data-[state=inactive]:hidden">
                <Suspense fallback={<Fallback />}>
                  {releasesVisited && <Releases active={tab === 'music' && musicTab === 'releases'} />}
                </Suspense>
              </TabsContent>
            </Tabs>
          </div>
        )}
        {tab === 'visualizer' && <Visualizer />}
        {tab === 'artists'    && <Artists />}
        {tab === 'genres'     && <Genres />}
        {tab === 'analytics'  && <div className="space-y-4"><Analytics /><AdAnalytics /></div>}
        {tab === 'advertising' && <Advertising />}
        {tab === 'revenue'    && <Revenue />}
        {tab === 'campaigns'  && <Campaigns />}
        {tab === 'events'     && <Events />}
        {tab === 'merch'      && <Merch />}
        {tab === 'mailing'    && <MailingList />}
        {tab === 'settings'   && <Settings />}
      </Suspense>
    </AdminLayout>
  );
};

export default Admin;
