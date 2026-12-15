import { useEffect, useMemo, useState } from 'react';
import { Download, Megaphone } from 'lucide-react';
import { adFormats, AdReportRow } from '@/ads/types';
import { adminCall } from '../lib/api';

const day = (d:Date) => d.toISOString().slice(0,10);
const labels = ['Sponsor','Campaign','Format','Offers','Started','Qualified','Completed','25%','50%','75%','CTA clicks','Qualified sessions','Errors','Dismissed','Qualified seconds','Visible 2s','Unmuted 2s'];
const fields = (r:AdReportRow) => [
  r.sponsor,r.title,adFormats[r.format],r.offers,r.starts,r.qualified,r.completions,r.q25,r.q50,r.q75,r.clicks,r.sessions,r.errors,r.dismissed,r.seconds,r.visible_impressions,r.audible_impressions,
];
const csvField = (x:string|number) => {
  const s = String(x);
  return '"' + (typeof x === 'string' && /^\s*[=+@\-\t\r]/.test(s) ? "'"+s : s).replace(/"/g,'""') + '"';
};
const percent = (n:number,d:number) => d > 0 ? `${(100*n/d).toFixed(1)}%` : '—';

export default function AdvertisementAnalytics() {
  const [from, setFrom] = useState(day(new Date(Date.now()-29*86400000)));
  const [to, setTo] = useState(day(new Date()));
  const [sponsor, setSponsor] = useState('');
  const [rows, setRows] = useState<AdReportRow[]>([]);
  const [state, setState] = useState<'loading'|'error'|'ready'>('loading');
  const [revision, setRevision] = useState(0);
  useEffect(()=>{
    let current = true;
    const a = Date.parse(from+'T00:00:00Z'), b = Date.parse(to+'T00:00:00Z')+86400000;
    if (!(b>a) || b-a>93*86400000) { setRows([]); setState('error'); return; }
    setState('loading');
    void adminCall<{data:AdReportRow[]}>({op:'ads.report',payload:{from:new Date(a).toISOString(),to:new Date(b).toISOString()}})
      .then(r=>{ if(current){setRows(r.data);setState('ready');} })
      .catch(()=>{if(current){setRows([]);setState('error');}});
    return ()=>{current=false;};
  },[from,to,revision]);
  const visible = useMemo(()=>rows.filter(r=>!sponsor||r.sponsor===sponsor),[rows,sponsor]);
  const sum = (k:'offers'|'starts'|'qualified'|'completions'|'clicks')=>visible.reduce((s,r)=>s+Number(r[k]),0);
  const exportCsv = () => {
    const data = [['UTC start day','UTC end day',...labels],...visible.map(r=>[from,to,...fields(r)])]
      .map(line=>line.map(csvField).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a'); a.href=url; a.download=`artist-node-ads-${from}-${to}.csv`; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  return <section className="admin-glass rounded-2xl p-4 sm:p-6 space-y-4" aria-labelledby="ads-analytics">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 id="ads-analytics" className="flex items-center gap-2 font-semibold text-xl"><Megaphone size={20}/> Advertisement Analytics</h2>
        <p className="text-sm text-white/65">First-party delivery and engagement · dates in UTC</p></div>
      <button onClick={exportCsv} disabled={state!=='ready'||!visible.length} className="inline-flex gap-2 items-center rounded-xl border border-violet-300/30 bg-violet-500/20 px-3 py-2 text-sm disabled:opacity-40"><Download size={16}/> Export CSV</button>
    </div>
    <div className="flex flex-wrap gap-3">
      <label className="space-y-1 text-sm">From (UTC)<input className="block rounded-lg bg-[#211c2c] border border-white/15 p-2" type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <label className="space-y-1 text-sm">Through (UTC)<input className="block rounded-lg bg-[#211c2c] border border-white/15 p-2" type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
      <label className="space-y-1 text-sm">Sponsor<select className="block rounded-lg bg-[#211c2c] border border-white/15 p-2" value={sponsor} onChange={e=>setSponsor(e.target.value)}>
        <option value="">All sponsors</option>{[...new Set(rows.map(r=>r.sponsor))].map(s=><option key={s}>{s}</option>)}
      </select></label>
    </div>
    {state==='loading' ? <p role="status">Loading ad delivery…</p>
      : state==='error' ? <p role="alert">Ad data is unavailable. Select a valid range of up to 93 days or <button className="underline" onClick={()=>setRevision(n=>n+1)}>retry</button>.</p>
      : <>
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2">
          {[
            ['Ad offers',sum('offers')],['Playback starts',sum('starts')],['Qualified impressions',sum('qualified')],
            ['Completion rate',percent(sum('completions'),sum('starts'))],['Sponsor link clicks',sum('clicks')],
          ].map(([label,value])=><div key={label} className="rounded-xl border border-white/10 bg-white/5 p-3">
            <p className="text-xs text-white/65">{label}</p><p className="font-semibold tabular-nums text-2xl">{value}</p></div>)}
        </div>
        {!visible.length ? <p className="text-white/65 text-sm">No ad deliveries in this reporting window.</p>
          : <div className="overflow-auto rounded-xl border border-white/10" tabIndex={0} role="region" aria-label="Advertisement delivery by campaign">
            <table className="text-left text-sm whitespace-nowrap w-full"><thead className="bg-white/10">
              <tr>{labels.map(l=><th key={l} className="px-3 py-2">{l}</th>)}</tr></thead>
              <tbody>{visible.map(r=><tr className="border-t border-white/10" key={JSON.stringify([r.campaign_id,r.sponsor,r.title,r.format])}>
                {fields(r).map((v,i)=><td className="px-3 py-2" key={i}>{v}</td>)}</tr>)}</tbody></table></div>}
      </>}
    <p className="text-xs leading-relaxed text-white/70">
      Qualified means at least two seconds of measured unmuted audio for audio ads, or two seconds in a visible tab with at least half the creative in view for image and video ads.
      Quartiles use qualified time. Completion rate uses reported completions divided by starts. Clicks are deduplicated per delivery. A session is not a person.
      These are first-party estimates, not independently audited billing figures.
    </p>
  </section>;
}
