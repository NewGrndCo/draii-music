import { useEffect, useState } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { ADMIN_TOKEN_KEY, getAdminToken } from '../lib/api';

type Action = 'set-owner' | 'set-demo' | 'disable-demo';
type Reply = { token?: string; demoEnabled?: boolean };
async function access(action: 'status' | Action, fields: Record<string, string> = {}): Promise<Reply> {
  const { data, error } = await supabase.functions.invoke('admin-auth', {
    body: { action, token: getAdminToken(), ...fields },
  });
  if (error) {
    const response = error.context;
    if (response instanceof Response) {
      if (response.status === 401) {
        sessionStorage.removeItem(ADMIN_TOKEN_KEY);
        window.dispatchEvent(new Event('admin-session-expired'));
      }
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || 'Couldn’t update admin access.');
    }
    throw new Error('Couldn’t reach admin access. Try again.');
  }
  return data;
}
const numeric = (value: string) => value.replace(/\D/g, '').slice(0, 12);
const pinStyle = 'border-white/15 bg-black/20 text-base text-white';

export default function AccessSettings() {
  const [demoEnabled, setDemoEnabled] = useState<boolean | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [currentPin, setCurrent] = useState('');
  const [newPin, setNew] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let active = true;
    access('status').then((data) => { if (active) setDemoEnabled(!!data.demoEnabled); })
      .catch((e: Error) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, []);
  const choose = (next: Action | null) => {
    setAction(next); setCurrent(''); setNew(''); setConfirm(''); setError(''); setNotice('');
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!action || busy) return;
    setError('');
    if (action !== 'disable-demo' && (newPin.length < 8 || (action === 'set-owner' && newPin !== confirm))) {
      setError('Enter an 8–12 digit PIN and confirm it if changing owner access.'); return;
    }
    setBusy(true);
    try {
      const data = await access(action, { currentPin, newPin });
      if (action === 'set-owner') {
        if (!data.token) throw new Error('Sign in again with your new owner PIN.');
        sessionStorage.setItem(ADMIN_TOKEN_KEY, data.token);
      } else {
        setDemoEnabled(!!data.demoEnabled);
      }
      const message = action === 'set-owner' ? 'Owner PIN changed. Other owner sessions are signed out.'
        : action === 'set-demo' ? 'Demo PIN saved. Share it with the admin link. Previous demo access has been revoked.'
        : 'Demo access is off. All prior demo sessions have been revoked.';
      choose(null);
      setNotice(message);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t save the change.');
    } finally {
      setBusy(false);
    }
  };

  return <section aria-labelledby="admin-access-settings" className="admin-glass space-y-4 rounded-2xl p-4 sm:p-5">
    <div>
      <h2 id="admin-access-settings" className="text-lg font-semibold">Admin access</h2>
      <p className="text-sm text-white/65">Keep your owner PIN private. Give guests a separate, read-only demo PIN.</p>
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-3 rounded-xl border border-white/10 p-4">
        <h3 className="flex items-center gap-2 font-semibold"><KeyRound size={16} /> Owner PIN</h3>
        <p className="text-sm text-white/65">Full access. Changing it signs out other owner sessions.</p>
        <Button type="button" variant="secondary" onClick={() => choose('set-owner')} disabled={busy}>Change owner PIN</Button>
      </div>
      <div className="space-y-3 rounded-xl border border-white/10 p-4">
        <h3 className="flex items-center gap-2 font-semibold"><ShieldCheck size={16} /> Demo PIN</h3>
        <p className="text-sm text-white/65">Guests can explore the dashboard. All private data and editing are blocked.</p>
        <p className="text-xs text-indigo-200">{demoEnabled === null ? 'Status unavailable' : demoEnabled ? 'Demo access on' : 'Demo access off'}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => choose('set-demo')} disabled={busy}>{demoEnabled ? 'Replace demo PIN' : 'Set demo PIN'}</Button>
          {demoEnabled && <Button type="button" variant="ghost" className="text-white" onClick={() => choose('disable-demo')} disabled={busy}>Turn demo off</Button>}
        </div>
      </div>
    </div>
    {action && <form onSubmit={save} className="max-w-md space-y-3 rounded-xl border border-violet-300/25 p-4">
      <h3 className="font-semibold">{action === 'set-owner' ? 'Change owner PIN' : action === 'set-demo' ? 'Set a new demo PIN' : 'Turn off demo access'}</h3>
      <label className="block space-y-1 text-sm">Current owner PIN<Input className={pinStyle} type="password" autoComplete="current-password" maxLength={256} value={currentPin} onChange={(e) => setCurrent(e.target.value)} required /></label>
      {action !== 'disable-demo' && <label className="block space-y-1 text-sm">New {action === 'set-owner' ? 'owner' : 'demo'} PIN (8–12 digits)
        <Input className={pinStyle} type="password" autoComplete="new-password" inputMode="numeric" value={newPin} onChange={(e) => setNew(numeric(e.target.value))} minLength={8} required />
      </label>}
      {action === 'set-owner' && <label className="block space-y-1 text-sm">Confirm new owner PIN
        <Input className={pinStyle} type="password" autoComplete="new-password" inputMode="numeric" value={confirm} onChange={(e) => setConfirm(numeric(e.target.value))} minLength={8} required />
      </label>}
      {action === 'set-demo' && <p className="text-xs text-white/65">Keep the code somewhere safe before saving. It isn’t displayed again. You can replace it at any time.</p>}
      <div className="flex gap-2"><Button type="submit" disabled={busy}>{busy ? 'Saving…' : action === 'disable-demo' ? 'Disable demo' : 'Save PIN'}</Button>
      <Button type="button" variant="ghost" className="text-white" onClick={() => choose(null)} disabled={busy}>Cancel</Button></div>
    </form>}
    {error && <p role="alert" className="text-sm text-rose-200">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-200">{notice}</p>}
  </section>;
}
