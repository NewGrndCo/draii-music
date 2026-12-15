import { FormEvent, useEffect, useState } from 'react';
import { CalendarDays, Megaphone, Plus, Save } from 'lucide-react';
import { adminCall, adminList, adminInsert, adminUpdate, adminUploadFile } from '../lib/api';
import { adFormats, AdCampaign, AdFormat, AdSettings } from '@/ads/types';

const input = 'w-full min-w-0 rounded-xl border border-white/15 bg-[#211c2c] px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-violet-400';
const panel = 'admin-glass rounded-2xl p-4 sm:p-6 space-y-4';
const button = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2 bg-violet-500/25 hover:bg-violet-500/40 border border-violet-400/30 disabled:opacity-50';
const formats = Object.keys(adFormats) as AdFormat[];
const fresh = (): AdCampaign => ({
  id:'', sponsor:'', title:'', format:'audio_image', enabled:false,
  starts_at:new Date().toISOString(), ends_at:null, duration:15,
  media_path:null, image_path:null, click_url:null, priority:5, session_cap:2,
});
const localDate = (value: string | null) => {
  if (!value) return '';
  const d = new Date(value);
  return new Date(d.getTime()-d.getTimezoneOffset()*60_000).toISOString().slice(0,16);
};
const utcDate = (value: string) => value ? new Date(value).toISOString() : null;
const ext = {
  'audio/mpeg':'mp3', 'audio/mp4':'m4a', 'audio/wav':'wav', 'audio/x-wav':'wav', 'audio/ogg':'ogg',
  'video/mp4':'mp4','video/webm':'webm','image/png':'png','image/jpeg':'jpg','image/webp':'webp',
} as Record<string,string>;
const limits = { 'sponsor-audio':10, 'sponsor-video':50, 'sponsor-images':5 } as const;

async function upload(bucket: keyof typeof limits, file: File) {
  if (!ext[file.type] || !file.type.startsWith(bucket === 'sponsor-images' ? 'image/' : bucket.slice(8)+'/')) {
    throw new Error('Choose a supported audio, video or image file for this format.');
  }
  if (file.size > limits[bucket] * 1024 * 1024 || !file.size) throw new Error(`Maximum file size is ${limits[bucket]} MB.`);
  const path = `${crypto.randomUUID()}.${ext[file.type]}`;
  await adminUploadFile(bucket, path, file);
  return path;
}
function Field({ title, children }: { title:string; children:React.ReactNode }) {
  return <label className="block min-w-0 space-y-1.5"><span className="block text-sm text-white/80">{title}</span>{children}</label>;
}

export default function Advertising() {
  const [settings, setSettings] = useState<AdSettings | null>(null);
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [edit, setEdit] = useState(fresh);
  const [media, setMedia] = useState<File | null>(null);
  const [image, setImage] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');
  const [loading, setLoading] = useState(true);
  function load() {
    setLoading(true); setFailure('');
    Promise.all([adminCall<{data:AdSettings}>({op:'ads.settings'}),adminList<AdCampaign>('ad_campaigns')])
      .then(([s, rows])=>{setSettings(s.data); setCampaigns(rows);})
      .catch(()=>setFailure('Advertising could not load. Check the connection and advertising backend before retrying.'))
      .finally(()=>setLoading(false));
  }
  useEffect(load, []);
  const field = <K extends keyof AdCampaign>(key:K,value:AdCampaign[K]) => setEdit(pre=>({...pre,[key]:value}));
  const selectCampaign = (ad:AdCampaign) => { setEdit(ad); setMedia(null); setImage(null); setFailure(''); setNotice(''); };
  const doSave = async (task:()=>Promise<void>, success:string) => {
    setBusy(true); setFailure(''); setNotice('');
    try { await task(); setNotice(success); }
    catch (error) { setFailure(error instanceof Error ? error.message : 'Unable to save.'); }
    finally { setBusy(false); }
  };
  const saveSettings = (e:FormEvent) => {
    e.preventDefault();
    void doSave(async () => {
      if (!settings) return;
      const s = await adminCall<{data:AdSettings}>({op:'ads.settings',payload:settings});
      setSettings(s.data);
    }, 'Site delivery rules saved.');
  };
  const save = (e:FormEvent) => {
    e.preventDefault();
    void doSave(async () => {
      if (!edit.sponsor.trim() || !edit.title.trim()) throw new Error('Enter a sponsor and campaign name.');
      if (edit.ends_at && edit.starts_at >= edit.ends_at) throw new Error('The end time must be after the start.');
      if (edit.click_url && !/^https:\/\//i.test(edit.click_url)) throw new Error('The sponsor link must start with https://.');
      const { id, ...draft } = edit;
      const wantsMedia = draft.format !== 'image';
      const wantsImage = draft.format === 'image' || draft.format === 'audio_image';
      if (wantsMedia && !media && !draft.media_path) throw new Error('Add the audio or video file.');
      if (wantsImage && !image && !draft.image_path) throw new Error('Add the sponsor image.');
      draft.media_path = !wantsMedia ? null : media ? await upload(draft.format === 'video' ? 'sponsor-video' : 'sponsor-audio',media) : draft.media_path;
      draft.image_path = !wantsImage ? null : image ? await upload('sponsor-images',image) : draft.image_path;
      const saved = id ? await adminUpdate<AdCampaign>('ad_campaigns',id,draft) : await adminInsert<AdCampaign>('ad_campaigns',draft);
      setCampaigns(rows=>rows.some(x=>x.id===saved.id)?rows.map(x=>x.id===saved.id?saved:x):[saved,...rows]);
      selectCampaign(saved);
    }, 'Campaign saved.');
  };

  return <section className="space-y-5 max-w-7xl" aria-labelledby="advertising-title">
    <div className="flex items-center gap-3">
      <div className="rounded-2xl p-3 bg-violet-400/15 text-violet-200"><Megaphone size={25}/></div>
      <div><p className="text-xs uppercase tracking-widest text-violet-300">Artist Node · Sponsorships</p>
        <h2 className="text-2xl sm:text-3xl font-semibold" id="advertising-title">Advertising</h2>
        <p className="text-sm text-white/65">Create campaigns and control when listeners hear or see them.</p></div>
    </div>
    {failure && <p role="alert" className="rounded-lg bg-rose-500/15 p-3 text-rose-100">{failure} {!settings && <button className="underline" onClick={load}>Retry</button>}</p>}
    {notice && <p role="status" className="rounded-lg bg-emerald-400/15 p-3 text-emerald-100">{notice}</p>}
    {loading && <p role="status">Loading advertising…</p>}
    {settings && <>
      <form onSubmit={saveSettings} className={panel}>
        <div className="flex flex-wrap justify-between items-center gap-2">
          <h3 className="font-semibold text-lg">Site delivery rules</h3>
          <label className="flex items-center gap-2 rounded-full px-3 py-1.5 text-sm bg-violet-400/15">
            <input type="checkbox" checked={settings.enabled} onChange={e=>setSettings({...settings,enabled:e.target.checked})}/> Enable ads on site
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field title="Completed tracks between ads"><input className={input} type="number" required min={1} max={30} value={settings.track_interval} onChange={e=>setSettings({...settings,track_interval:e.target.valueAsNumber})}/></Field>
          <Field title="Maximum ads per session"><input className={input} type="number" required min={1} max={20} value={settings.session_cap} onChange={e=>setSettings({...settings,session_cap:e.target.valueAsNumber})}/></Field>
          <Field title="Minimum seconds between ads"><input className={input} type="number" required min={30} max={3600} value={settings.cooldown_seconds} onChange={e=>setSettings({...settings,cooldown_seconds:e.target.valueAsNumber})}/></Field>
        </div>
        <p className="text-sm text-white/65">Ads only appear between songs. Skipping doesn’t move listeners closer to an ad.</p>
        <button className={button} disabled={busy}><Save size={16}/> Save delivery rules</button>
      </form>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,290px)_1fr]">
        <section className={panel}>
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-lg">Campaigns</h3>
            <button className={button} disabled={busy} onClick={()=>selectCampaign(fresh())}><Plus size={16}/> New</button></div>
          {!campaigns.length && <p className="text-sm text-white/60">No campaigns yet. A draft won’t serve until you enable it.</p>}
          {campaigns.map(c=>{
            const state = !c.enabled ? 'Paused / draft' : c.ends_at && Date.parse(c.ends_at)<=Date.now() ? 'Ended' :
              Date.parse(c.starts_at)>Date.now() ? 'Scheduled' : settings.enabled ? 'Eligible' : 'Site delivery off';
            return <button key={c.id} type="button" disabled={busy} aria-pressed={edit.id===c.id} onClick={()=>selectCampaign(c)}
              className={`w-full px-3 py-2.5 text-left rounded-xl border ${edit.id===c.id?'border-violet-400/50 bg-violet-400/15':'border-white/10 bg-white/5'}`}>
              <span className="block font-medium truncate">{c.title}</span>
              <span className="block truncate text-xs text-white/65">{c.sponsor} · {adFormats[c.format]}</span>
              <span className="text-xs text-violet-200">{state}</span>
            </button>;
          })}
        </section>
        <form className={panel} onSubmit={save} key={edit.id || 'draft'}>
          <div className="flex items-center justify-between flex-wrap gap-3"><h3 className="text-lg font-semibold">{edit.id ? 'Edit campaign' : 'New campaign'}</h3>
            <label className="text-sm flex gap-2 items-center"><input type="checkbox" checked={edit.enabled} onChange={e=>field('enabled',e.target.checked)}/> Enable campaign</label></div>
          <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
            <Field title="Sponsor"><input className={input} maxLength={100} value={edit.sponsor} onChange={e=>field('sponsor',e.target.value)} required /></Field>
            <Field title="Campaign name"><input className={input} maxLength={120} value={edit.title} onChange={e=>field('title',e.target.value)} required /></Field>
            <Field title="Ad format"><select className={input} value={edit.format} onChange={e=>{
              const format = e.target.value as AdFormat;
              setMedia(null); setImage(null);
              setEdit(c=>({...c,format,media_path:null,image_path:null}));
            }}>{formats.map(f=><option value={f} key={f}>{adFormats[f]}</option>)}</select></Field>
            <Field title={edit.format==='image'?'Display duration (seconds)':'Creative duration (seconds; match file)'}><input className={input} type="number" min={3} max={60} required value={edit.duration} onChange={e=>field('duration',e.target.valueAsNumber)} /></Field>
            {edit.format!=='image' && <Field title={edit.format==='video'?'Video file · up to 50 MB':'Audio file · up to 10 MB'}>
              <input className={input} key={edit.format+'media'} type="file" accept={edit.format==='video'?'video/mp4,video/webm':'audio/mpeg,audio/mp4,audio/wav,audio/x-wav,audio/ogg'} onChange={e=>setMedia(e.target.files?.[0]??null)} />
              {edit.media_path && !media && <span className="block text-xs text-emerald-200">Creative stored</span>}</Field>}
            {['image','audio_image'].includes(edit.format) && <Field title="Sponsor artwork · up to 5 MB"><input className={input} key={edit.format+'art'} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setImage(e.target.files?.[0]??null)}/>
              {edit.image_path && !image && <span className="block text-xs text-emerald-200">Artwork stored</span>}</Field>}
            <div className="sm:col-span-2 text-xs flex gap-1 items-center text-white/55"><CalendarDays size={14}/> Schedule uses your current browser time zone.</div>
            <Field title="Starts"><input className={input} type="datetime-local" required value={localDate(edit.starts_at)} onChange={e=>{if(e.target.value) field('starts_at',utcDate(e.target.value)!);}} /></Field>
            <Field title="Ends (optional)"><input className={input} type="datetime-local" value={localDate(edit.ends_at)} onChange={e=>field('ends_at',utcDate(e.target.value))} /></Field>
            <Field title="Priority (1–10; highest first)"><input className={input} type="number" min={1} max={10} required value={edit.priority} onChange={e=>field('priority',e.target.valueAsNumber)} /></Field>
            <Field title="Campaign cap per session"><input className={input} type="number" min={1} max={20} required value={edit.session_cap} onChange={e=>field('session_cap',e.target.valueAsNumber)} /></Field>
            <div className="sm:col-span-2"><Field title="Sponsor destination URL (optional)"><input type="url" className={input} placeholder="https://…" value={edit.click_url??''} onChange={e=>field('click_url',e.target.value||null)} /><span className="block text-xs text-white/60">Listeners can tap the ad artwork or the Sponsor site button to open this link.</span></Field></div>
          </fieldset>
          <button className={button} disabled={busy}><Save size={16}/> {busy ? 'Saving…' : 'Save campaign'}</button>
          <p className="text-xs text-white/55">Pause instead of deleting to preserve reporting. Active changes apply to future deliveries.</p>
        </form>
      </div>
    </>}
  </section>;
}
