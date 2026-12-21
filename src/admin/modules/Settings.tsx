import { DEFAULT_MUSIC_SHARE_MESSAGE, getMusicShareMessage, MUSIC_SHARE_MESSAGE_MAX } from '@/utils/shareUtils';
import AccessSettings from './AccessSettings';
import HomepageSectionManagement from './HomepageSectionManagement';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, ImageIcon, Loader2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { adminList, adminUpdate, adminUploadFile } from '../lib/api';
import { CollectionField, CollectionState } from '../components/CollectionPanel';
import { actionStyle, errorMessage, inputStyle, outlineStyle, webUrl } from '../lib/collection';
import { toast } from 'sonner';
import { getLibraryLayout, homepageSections, setLibraryLayout } from '@/lib/libraryLayout';

interface Profile {
  id: string;
  bio: string;
  socials: Record<string, string>;
  frontend_sections: string[];
  logo_url: string | null;
  location: string;
  footer_text: string;
  share_message: string;
  homepage_music_mode?: 'next_up' | 'instagram';
  instagram_song_ids?: string[];
  detailed_bio: string;
  artist_image_url: string | null;
  mailing_modal_enabled: boolean;
  mailing_required: boolean;
  support_fund_enabled: boolean;
  stripe_payment_link: string | null;
}

const SECTION_LABELS: Record<string, string> = {
  trending: 'Trending songs',
  next_up: 'Next Up songs',
  events: 'Upcoming events',
  merch: 'Merch slider',
  about: 'About the artist',
};
const ALL_SECTIONS = Object.keys(SECTION_LABELS);
const baseKey = (s: string) => s.startsWith('!') ? s.slice(1) : s;
const socialFields = [
  ['instagram', 'Instagram'], ['twitter', 'X / Twitter'], ['facebook', 'Facebook'],
  ['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['spotify', 'Spotify'], ['apple', 'Apple Music'],
] as const;
const editableFields = [
  'bio', 'socials', 'frontend_sections', 'logo_url', 'location', 'footer_text', 'detailed_bio',
  'artist_image_url', 'mailing_modal_enabled', 'mailing_required', 'share_message',
] as const;
type AssetKey = 'logo_url' | 'artist_image_url';
const assetKeys: AssetKey[] = ['logo_url', 'artist_image_url'];

function normalize(row: Profile): Profile {
  const sections = Array.isArray(row.frontend_sections) ? [...row.frontend_sections] : [];
  ALL_SECTIONS.forEach((key) => { if (!sections.some((value) => baseKey(value) === key)) sections.push(key); });
  return {
    id: row.id, bio: row.bio ?? '', socials: row.socials ?? {}, frontend_sections: sections,
    logo_url: row.logo_url ?? null, location: row.location ?? '', footer_text: row.footer_text ?? '',
    share_message: row.share_message ?? '',
    homepage_music_mode: row.homepage_music_mode, instagram_song_ids: row.instagram_song_ids,
    detailed_bio: row.detailed_bio ?? '', artist_image_url: row.artist_image_url ?? null,
    mailing_modal_enabled: row.mailing_modal_enabled ?? true, mailing_required: row.mailing_required ?? false,
    support_fund_enabled: row.support_fund_enabled ?? true, stripe_payment_link: row.stripe_payment_link ?? null,
  };
}

function Panel({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  return <section className="admin-glass min-w-0 space-y-4 rounded-2xl p-4 sm:p-5"><div>
    <h3 className="text-base font-semibold">{title}</h3>{help && <p className="mt-1 text-sm text-white/65">{help}</p>}
  </div>{children}</section>;
}

function AssetControl({ label, value, file, onFile, onChange, disabled }: {
  label: string; value: string | null; file?: File; onFile: (file?: File) => void;
  onChange: (value: string | null) => void; disabled: boolean;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const id = label === 'Logo' ? 'settings-logo' : 'settings-portrait';
  const preview = webUrl(value) || (value?.startsWith('/') && !value.startsWith('//') ? value : null);
  return <div className="flex flex-wrap items-start gap-3 rounded-xl border border-white/10 p-3">
    <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-white/5">
      <ImageIcon className="h-5 w-5 text-white/45" aria-hidden />
      {preview && !file && <img key={preview} src={preview} alt="" onError={(e) => { e.currentTarget.hidden = true; }} className="absolute inset-0 h-full w-full bg-[#1d1726] object-contain" />}
    </div>
    <div className="min-w-0 flex-[1_1_180px] space-y-2">
      <CollectionField id={id} label={label + ' URL'} type="url" placeholder="https://" value={value ?? ''}
        disabled={disabled || !!file} onChange={(e) => onChange(e.target.value || null)} />
      <input ref={fileInput} hidden type="file" accept="image/*" aria-label={`Upload ${label.toLowerCase()}`} onChange={(e) => {
        const next = e.target.files?.[0];
        e.target.value = '';
        if (!next) return;
        if (!next.type.startsWith('image/')) { toast.error('Choose an image file.'); return; }
        onFile(next);
      }} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" className={outlineStyle} disabled={disabled} onClick={() => fileInput.current?.click()}>Choose image</Button>
        {file && <Button size="sm" variant="ghost" disabled={disabled} onClick={() => onFile(undefined)}>Clear selection</Button>}
        {!file && !!value && <Button size="sm" variant="ghost" disabled={disabled} onClick={() => onChange(null)}>Remove image</Button>}
      </div>
      {file && <p className="break-all text-xs text-white/65">{file.name} · uploads when you save</p>}
    </div>
  </div>;
}

export default function Settings() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [saved, setSaved] = useState<Profile | null>(null);
  const [files, setFiles] = useState<Partial<Record<AssetKey, File>>>({});
  const [uploadCache, setUploadCache] = useState<Partial<Record<AssetKey, { file: File; url: string }>>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const refresh = () => {
    setLoading(true);
    setError(null);
    adminList<Profile>('artist_profile').then(([row]) => {
      if (!row) { setError('Artist profile not found.'); return; }
      const clean = normalize(row);
      setProfile(clean);
      setSaved(clean);
      setFiles({});
      setUploadCache({});
    }).catch(() => setError('Could not load settings.')).finally(() => setLoading(false));
  };
  useEffect(refresh, []);

  const change = <K extends keyof Profile>(key: K, value: Profile[K]) => setProfile((prev) => prev ? { ...prev, [key]: value } : prev);
  const changed = profile && saved
    ? editableFields.filter((key) => JSON.stringify(profile[key]) !== JSON.stringify(saved[key]))
    : [];
  const isDirty = changed.length > 0 || !!files.logo_url || !!files.artist_image_url;

  async function save() {
    if (!profile || !saved || !isDirty || saving) return;
    const payload: Record<string, unknown> = {};
    for (const key of changed) payload[key] = profile[key];
    if (changed.includes('share_message')) payload.share_message = profile.share_message.trim() || null;
    if (changed.includes('socials')) {
      const socials = { ...profile.socials };
      for (const [key, label] of socialFields) {
        if (socials[key] === saved.socials[key]) continue;
        const url = webUrl(socials[key]);
        if (socials[key]?.trim() && !url) { toast.error(`Enter a full http or https URL for ${label}.`); return; }
        socials[key] = url || '';
      }
      payload.socials = socials;
    }
    for (const asset of assetKeys) {
      if (files[asset] || !changed.includes(asset)) continue;
      const url = webUrl(profile[asset]);
      if (profile[asset]?.trim() && !url) { toast.error('Enter a full http or https image URL.'); return; }
      payload[asset] = url;
    }
    setSaving(true);
    try {
      for (const asset of assetKeys) {
        const file = files[asset];
        if (!file) continue;
        const cached = uploadCache[asset];
        if (cached?.file === file) { payload[asset] = cached.url; continue; }
        const ext = file.name.split('.').pop()?.toLowerCase();
        const safeExt = ext && /^[a-z0-9]{1,5}$/.test(ext) ? ext : 'img';
        const url = await adminUploadFile('song-art', `profile-${asset}-${crypto.randomUUID()}.${safeExt}`, file);
        setUploadCache((current) => ({ ...current, [asset]: { file, url } }));
        payload[asset] = url;
      }
      const updated = normalize(await adminUpdate<Profile>('artist_profile', profile.id, payload));
      setProfile(updated);
      setSaved(updated);
      setFiles({});
      setUploadCache({});
      try { sessionStorage.removeItem('artist-profile-cache-v2'); } catch { /* storage disabled */ }
      toast.success('Settings saved');
    } catch (err) { toast.error(errorMessage(err)); } finally { setSaving(false); }
  }

  function move(index: number, direction: -1 | 1) {
    if (!profile || saving) return;
    const next = homepageSections(profile.frontend_sections);
    const other = index + direction;
    if (other < 0 || other >= next.length) return;
    [next[index], next[other]] = [next[other], next[index]];
    change('frontend_sections', setLibraryLayout(next, getLibraryLayout(profile.frontend_sections)));
  }

  if (loading || error || !profile) return <CollectionState loading={loading} error={error} empty="Artist profile not found." onRetry={refresh} />;

  return <div className="max-w-5xl space-y-4">
    <div className="admin-glass flex flex-wrap items-start justify-between gap-3 rounded-2xl p-4 sm:p-5">
      <div><h2 className="text-lg font-semibold">Public site settings</h2><p className="mt-1 text-sm text-white/65">Manage what fans see and how they interact with your site.</p></div>
      <div className="flex flex-wrap items-center gap-2">
        <span role="status" className="text-xs text-white/75">{isDirty ? 'Unsaved changes' : 'All changes saved'}</span>
        {isDirty && <Button variant="outline" className={outlineStyle} disabled={saving} onClick={() => { setProfile(saved); setFiles({}); setUploadCache({}); }}>Discard</Button>}
        <Button className={actionStyle} disabled={!isDirty || saving} onClick={() => void save()}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Save changes
        </Button>
      </div>
    </div>
    <Tabs defaultValue="profile">
      <TabsList aria-label="Settings sections" className="grid h-auto max-w-full grid-cols-2 flex-wrap justify-start gap-1 sm:flex rounded-xl border border-white/10 !bg-[#211b30] p-1">
        {[['profile', 'Artist profile'], ['links', 'Social links'], ['site', 'Site layout'], ['listeners', 'Listener tools'], ['access', 'Admin access']].map(([key, label]) =>
          <TabsTrigger key={key} value={key} className="rounded-lg px-3 data-[state=active]:bg-purple-400/20">{label}</TabsTrigger>)}
      </TabsList>
      <TabsContent value="profile" className="grid gap-4 pt-2 data-[state=inactive]:hidden lg:grid-cols-2">
        <Panel title="Artist details" help="The location and short bio appear near the player. The full bio is used in About the Artist.">
          <CollectionField id="settings-location" label="Location" value={profile.location} disabled={saving} onChange={(e) => change('location', e.target.value)} />
          <div className="space-y-1.5"><Label htmlFor="settings-bio">Short bio</Label><Textarea id="settings-bio" rows={3} value={profile.bio} disabled={saving} className={inputStyle} onChange={(e) => change('bio', e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="settings-detailed-bio">Full bio</Label><Textarea id="settings-detailed-bio" rows={6} value={profile.detailed_bio} disabled={saving} className={inputStyle} onChange={(e) => change('detailed_bio', e.target.value)} /></div>
        </Panel>
        <Panel title="Brand images" help="Set the header logo and the image in About the Artist.">
          {assetKeys.map((key) => <AssetControl key={key} label={key === 'logo_url' ? 'Logo' : 'Artist portrait'} value={profile[key]} file={files[key]} disabled={saving}
            onFile={(file) => setFiles((current) => ({ ...current, [key]: file }))} onChange={(value) => change(key, value)} />)}
        </Panel>
      </TabsContent>
      <TabsContent value="links" className="pt-2 data-[state=inactive]:hidden">
        <Panel title="Social and streaming profiles" help="Use full profile URLs. Clearing Instagram, X, or YouTube restores the site’s existing default link for that service.">
          <div className="grid gap-4 sm:grid-cols-2">
            {socialFields.map(([key, label]) => <CollectionField key={key} id={`social-${key}`} label={label} type="url"
              value={profile.socials[key] || ''} disabled={saving} placeholder="https://" onChange={(e) => change('socials', { ...profile.socials, [key]: e.target.value })} />)}
          </div>
        </Panel>
      </TabsContent>
      <TabsContent value="site" forceMount className="grid gap-4 pt-2 data-[state=inactive]:hidden lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <HomepageSectionManagement key={profile.id} profileId={profile.id}
          initial={profile.homepage_music_mode && Array.isArray(profile.instagram_song_ids) ? {
            homepage_music_mode: profile.homepage_music_mode, instagram_song_ids: profile.instagram_song_ids,
          } : null}
          visible={!profile.frontend_sections.includes('!next_up')} />
        <Panel title="Homepage sections" help="Reorder the sections under the player, or switch off sections you don’t want to show. This never deletes their content.">
          <ol className="space-y-2">{homepageSections(profile.frontend_sections).map((raw, index) => {
            const key = baseKey(raw);
            const label = SECTION_LABELS[key] ?? key;
            const hidden = raw.startsWith('!');
            return <li key={`${key}-${index}`} className="flex min-w-0 flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-1">
              <span className="mr-auto min-w-0 break-words text-sm">{label} <span className="ml-1 text-xs text-white/60">{hidden ? 'Hidden' : 'Visible'}</span></span>
              <Button size="icon" variant="ghost" disabled={saving} aria-label={`${hidden ? 'Show' : 'Hide'} ${label}`} onClick={() => change('frontend_sections', profile.frontend_sections.map((value, i) => i === index ? (hidden ? key : `!${key}`) : value))}>
                {hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
              <Button size="icon" variant="ghost" aria-label={`Move ${label} up`} disabled={saving || index === 0} onClick={() => move(index, -1)}><ArrowUp className="h-4 w-4" /></Button>
              <Button size="icon" variant="ghost" aria-label={`Move ${label} down`} disabled={saving || index === homepageSections(profile.frontend_sections).length - 1} onClick={() => move(index, 1)}><ArrowDown className="h-4 w-4" /></Button>
            </li>;
          })}</ol>
        </Panel>
        <Panel title="Music Library" help="Choose one release layout for all listeners. Visitors won't see a layout switch.">
          <div className="space-y-2">
            <Label htmlFor="settings-library-layout">Public release layout</Label>
            <select id="settings-library-layout" className={inputStyle + ' w-full rounded-md border px-3 py-2'} disabled={saving}
              value={getLibraryLayout(profile.frontend_sections)} onChange={(e) =>
                change('frontend_sections', setLibraryLayout(profile.frontend_sections, e.target.value === 'grid' ? 'grid' : 'cover-flow'))}>
              <option value="cover-flow">Cover Flow</option>
              <option value="grid">Grid</option>
            </select>
          </div>
        </Panel>
        <Panel title="Footer" help="Set the credit at the bottom of the public website. The current year is handled by the site.">
          <CollectionField id="settings-footer" label="Footer credit" value={profile.footer_text} disabled={saving} onChange={(e) => change('footer_text', e.target.value)} />
        </Panel>
      </TabsContent>
      <TabsContent value="listeners" className="grid gap-4 pt-2 data-[state=inactive]:hidden lg:grid-cols-2">
        <Panel title="Mailing list pop-up" help="Optional signup can interrupt a first home visit. Requiring signup also applies to first-time visitors from shared links.">
          <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 p-3 text-sm">
            Offer optional signup
            <Switch className="data-[state=checked]:!bg-violet-600 data-[state=unchecked]:!bg-white/15" checked={profile.mailing_modal_enabled} disabled={saving || profile.mailing_required} onCheckedChange={(enabled) => change('mailing_modal_enabled', enabled)} />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 p-3 text-sm">
            Require signup before listening
            <Switch className="data-[state=checked]:!bg-violet-600 data-[state=unchecked]:!bg-white/15" checked={profile.mailing_required} disabled={saving} onCheckedChange={(enabled) => change('mailing_required', enabled)} />
          </label>
          {profile.mailing_required && <p className="text-xs text-amber-200">Required signup overrides the optional prompt.</p>}
        </Panel>
        <Panel title="Share message" help="Prefills the text when someone shares a song or project from the site. The link preview still uses the original title and artwork.">
          <Label htmlFor="settings-share-message">Default share message</Label>
          <Textarea id="settings-share-message" rows={3} maxLength={MUSIC_SHARE_MESSAGE_MAX} value={profile.share_message}
            placeholder={DEFAULT_MUSIC_SHARE_MESSAGE} disabled={saving} className={inputStyle}
            onChange={(e) => change('share_message', e.target.value)} />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/65">
            <span>Leave blank to use the default.</span><span>{profile.share_message.length}/{MUSIC_SHARE_MESSAGE_MAX}</span>
          </div>
          <p className="whitespace-pre-wrap break-words rounded-xl border border-white/10 p-3 text-sm text-white/80">{getMusicShareMessage(profile.share_message)}</p>
        </Panel>
        <Panel title="Artist support" help="The public support button needs both an enabled Support Fund and a configured Stripe checkout link. Edit these under Revenue → Support Fund.">
          <p className="rounded-xl border border-white/10 p-3 text-sm text-white/80">
            {profile.support_fund_enabled && webUrl(profile.stripe_payment_link) ? 'Enabled · checkout link configured' :
              profile.support_fund_enabled ? 'Not shown · checkout link missing' : 'Not shown · support fund disabled'}
          </p>
        </Panel>
      </TabsContent>
      <TabsContent value="access" className="pt-2 data-[state=inactive]:hidden"><AccessSettings /></TabsContent>
    </Tabs>
  </div>;
}
