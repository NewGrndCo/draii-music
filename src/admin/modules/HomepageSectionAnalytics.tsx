import { useEffect, useState } from 'react';
import { Instagram } from 'lucide-react';
import { adminCall } from '../lib/api';
import type { HomepageSectionMode } from '@/lib/homepageAnalytics';

interface SectionStats { impressions: number; selections: number; starts: number; seconds: number }
interface HomepageReport {
  sessions: number;
  listenerSessions: number;
  instagramSessions: number;
  instagramReferrers: number;
  instagramTagged: number;
  instagramListenerSessions: number;
  modes: Record<HomepageSectionMode, SectionStats>;
}

const conversion = (listeners: number, sessions: number) => sessions ? (100 * listeners / sessions).toFixed(1) + '%' : '—';
const listened = (seconds: number) => seconds < 60 ? seconds + ' sec' : Math.floor(seconds / 60).toLocaleString() + ' min ' + seconds % 60 + ' sec';
const cohorts: Array<{ name: string; key: HomepageSectionMode }> = [
  { name: 'Next Up', key: 'next_up' }, { name: 'Heard on Instagram', key: 'instagram' },
];

export default function HomepageSectionAnalytics() {
  const [report, setReport] = useState<HomepageReport | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    adminCall<{ data: HomepageReport }>({ op: 'homepage.analytics' })
      .then(({ data }) => { if (active) setReport(data); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);

  return <section className="admin-glass rounded-2xl p-3 md:p-5 space-y-3">
    <div>
      <h3 className="font-display text-base font-semibold flex items-center gap-2">
        <Instagram className="h-4 w-4 text-purple-300" aria-hidden="true" /> Homepage section analytics
      </h3>
      <p className="mt-1 text-xs text-white/65">Last 30 days · Observed browser sessions, not unique people.</p>
    </div>
    {failed ? <p className="text-sm text-white/65" role="status">Homepage analytics are currently unavailable.</p>
      : !report ? <p className="text-sm text-white/65" role="status">Loading homepage analytics…</p>
      : <>
        <div className="grid gap-2 sm:grid-cols-3">
          {[
            ['Instagram referral sessions', report.instagramSessions.toLocaleString(), report.instagramReferrers.toLocaleString() + ' referrer · ' + report.instagramTagged.toLocaleString() + ' tagged link'],
            ['Instagram visitor-to-listener', conversion(report.instagramListenerSessions, report.instagramSessions), report.instagramListenerSessions.toLocaleString() + ' sessions with playback'],
            ['All visitor-to-listener', conversion(report.listenerSessions, report.sessions), report.listenerSessions.toLocaleString() + ' listening / ' + report.sessions.toLocaleString() + ' observed sessions'],
          ].map(([label, value, subtitle]) => <div key={label} className="rounded-xl border border-white/10 p-3">
            <div className="text-xs text-white/70">{label}</div>
            <div className="mt-1 font-display text-xl tabular-nums">{value}</div>
            <div className="text-xs text-white/65">{subtitle}</div>
          </div>)}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {cohorts.map(({ name, key }) => {
            const stats = report.modes[key];
            return <div key={key} className="rounded-xl border border-white/10 p-3">
              <h4 className="mb-2 text-sm font-semibold">{name}</h4>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                {[
                  ['Section impressions', stats.impressions.toLocaleString()], ['Song selections', stats.selections.toLocaleString()],
                  ['Playback starts', stats.starts.toLocaleString()], ['Listening duration', listened(stats.seconds)],
                ].map(([label, value]) => <div key={label}>
                  <dt className="text-xs text-white/70">{label}</dt><dd className="tabular-nums">{value}</dd>
                </div>)}
              </dl>
            </div>;
          })}
        </div>
        <p className="text-xs text-white/65">Instagram attribution requires an Instagram referrer or an explicit <code>utm_source=instagram</code> tag. Unattributed visits aren’t counted as Instagram. Playback and duration are observed measures and may be incomplete.</p>
      </>}
  </section>;
}
