import { useState } from 'react';
import { BarChart3, LockKeyhole, MapPin, Music2, Plus, ShieldCheck } from 'lucide-react';
import AdminLayout from '../AdminLayout';
import PresentationQr from '../components/PresentationQr';
import { Button } from '@/components/ui/button';

const areas: Record<string, { name: string; help: string; sections: string[]; action?: string }> = {
  dashboard: { name: 'Dashboard', help: 'See your site activity and find the tools you use most.', sections: ['Recent activity', 'Top tracks', 'Geographic listenership'] },
  music: { name: 'Music', help: 'Upload tracks, manage metadata, and organize projects.', sections: ['Songs', 'Releases'], action: 'Upload song' },
  visualizer: { name: 'Visualizer Studio', help: 'Turn catalog songs into social-ready MP4 visualizers.', sections: ['Song selection', 'Preview & export'], action: 'Export MP4' },
  artists: { name: 'Artists', help: 'Manage collaborators and artist credits.', sections: ['Artist directory'], action: 'Add artist' },
  genres: { name: 'Genres', help: 'Organize your catalog with genre labels.', sections: ['Genre directory'], action: 'Add genre' },
  analytics: { name: 'Analytics', help: 'Understand how people find and listen to your music.', sections: ['Live listeners', 'Listening activity', 'Geographic listenership', 'Listen log', 'Traffic sources', 'Advertisement Analytics'] },
  revenue: { name: 'Revenue', help: 'Review income, expenses and support activity.', sections: ['Revenue overview', 'Expenses', 'Support fund & donations'] },
  advertising: { name: 'Advertising', help: 'Manage sponsor audio, images, video, and delivery rules.', sections: ['Delivery rules', 'Sponsor campaigns'], action: 'New campaign' },
  campaigns: { name: 'Campaigns', help: 'Create tracked links for promotions and releases.', sections: ['Campaign links'], action: 'Create campaign' },
  events: { name: 'Events', help: 'Manage shows, event artwork and ticket links.', sections: ['Upcoming shows', 'Past events'], action: 'Add event' },
  merch: { name: 'Merch', help: 'Manage products, imagery, and store links.', sections: ['Product catalog'], action: 'Add item' },
  mailing: { name: 'Mailing', help: 'Manage listener signups and your mailing list.', sections: ['Subscribers', 'Signup activity'] },
  settings: { name: 'Settings', help: 'Control what listeners see across your site.', sections: ['Artist profile', 'Social links', 'Site layout', 'Listener tools', 'Admin access'] },
};
const overview = {
  dashboard: ['Total plays', 'Live listeners', 'Catalog', 'Support'],
  analytics: ['Total plays', 'Total likes', 'Live now', 'Listen events'],
  revenue: ['Gross revenue', 'Expenses', 'Net revenue'],
};
const writeActions: Record<string, string> = { 'Delivery rules': 'Save rules', 'Admin access': 'Change PIN', 'Artist profile': 'Save changes', 'Advertisement Analytics': 'Export CSV' };
const hiddenTile = 'rounded-xl border border-white/10 bg-black/15';

export default function AdminDemo() {
  const [active, setActive] = useState('dashboard');
  const area = areas[active];
  const totals = overview[active as keyof typeof overview];
  return <AdminLayout active={active} onChange={setActive} demo>
    <div role="note" className="flex items-start gap-2 rounded-xl border border-indigo-300/25 bg-indigo-400/10 p-3 text-sm text-indigo-100">
      <ShieldCheck size={18} className="shrink-0" /> Demo access. Catalog entries, analytics, payments and contacts are hidden. No changes can be made.
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-xl font-semibold">{area.name}</h2><p className="text-sm text-white/65">{area.help}</p></div>
      {area.action && <Button type="button" disabled><Plus className="mr-1 h-4 w-4" />{area.action}</Button>}
    </div>
    {totals && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{totals.map((label) =>
      <div key={label} className={hiddenTile + ' p-4'}><p className="text-sm text-white/65">{label}</p><p aria-label="Private" className="mt-2 text-xl tracking-widest">•••</p></div>
    )}</div>}
    {active === 'dashboard' && <PresentationQr demo />}
    {area.sections.map((section) => <section key={section} className="admin-glass space-y-3 rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold">{section.includes('Geographic') ? <MapPin size={16} /> : active === 'music' ? <Music2 size={16} /> : <BarChart3 size={16} />}{section}</h3>
        {writeActions[section] && <Button type="button" variant="secondary" disabled>{writeActions[section]}</Button>}
      </div>
      <div className={hiddenTile + ' flex min-h-20 items-center justify-center gap-2 px-4 text-sm text-white/60'}><LockKeyhole size={15} /> Private in demo mode</div>
    </section>)}
  </AdminLayout>;
}
