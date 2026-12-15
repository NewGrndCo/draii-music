import React, { lazy, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, Delete, Keyboard, Loader2, Lock } from 'lucide-react';

const TOKEN_KEY = 'admin_auth_token';
const DEMO_KEY = 'artist_demo_token';
const AdminDemo = lazy(() => import('@/admin/modules/AdminDemo'));
type AccessRole = 'owner' | 'demo';

interface AdminGuardProps {
  children: React.ReactNode;
}

const AdminGuard: React.FC<AdminGuardProps> = ({ children }) => {
  const [checking, setChecking] = useState(true);
  const [role, setRole] = useState<AccessRole | null>(null);
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [useKeyboard, setUseKeyboard] = useState(false);
  const [loginError, setLoginError] = useState('');

  useEffect(() => {
    const expire = () => { setRole(null); setPassword(''); setUseKeyboard(false); };
    window.addEventListener('admin-session-expired', expire);
    const verify = async () => {
      const ownerToken = sessionStorage.getItem(TOKEN_KEY);
      const demoToken = sessionStorage.getItem(DEMO_KEY);
      const token = ownerToken || demoToken;
      const key = ownerToken ? TOKEN_KEY : DEMO_KEY;
      if (!token) {
        setChecking(false);
        return;
      }
      try {
        const { data, error } = await supabase.functions.invoke('admin-auth', {
          body: { action: 'verify', token },
        });
        if (!error && data?.valid && (ownerToken ? data.role === 'owner' || !data.role : data.role === 'demo')) {
          setRole(ownerToken ? 'owner' : 'demo');
        } else {
          sessionStorage.removeItem(key);
        }
      } catch {
        sessionStorage.removeItem(key);
      } finally {
        setChecking(false);
      }
    };
    verify();
    return () => window.removeEventListener('admin-session-expired', expire);
  }, []);

  useEffect(() => {
    if (role !== 'demo') return;
    let active = true;
    const verify = async () => {
      const token = sessionStorage.getItem(DEMO_KEY);
      const { data, error } = await supabase.functions.invoke('admin-auth', { body: { action: 'verify', token } });
      if (active && (error || !data?.valid || data.role !== 'demo')) {
        sessionStorage.removeItem(DEMO_KEY);
        setRole(null);
      }
    };
    const timer = window.setInterval(() => void verify(), 30_000);
    const onFocus = () => void verify();
    window.addEventListener('focus', onFocus);
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', onFocus); };
  }, [role]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || submitting) return;
    setLoginError('');
    setSubmitting(true);
    try {
      const { data, error } = await supabase.functions.invoke('admin-auth', {
        body: { action: 'login', password },
      });
      if (error || !data?.token) {
        setLoginError(error?.context instanceof Response && error.context.status === 429 ? 'Too many attempts. Try again in 15 minutes.' : 'That code didn’t work. Try again.');
        setPassword('');
        return;
      }
      const nextRole = data.role === 'demo' ? 'demo' : 'owner';
      setPassword('');
      sessionStorage.removeItem(nextRole === 'demo' ? TOKEN_KEY : DEMO_KEY);
      sessionStorage.setItem(nextRole === 'demo' ? DEMO_KEY : TOKEN_KEY, data.token);
      setRole(nextRole);
      toast.success(nextRole === 'demo' ? 'Read-only demo opened' : 'Welcome back');
    } catch {
      setLoginError('Couldn’t sign in right now. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-black text-white">
        <Loader2 className="h-6 w-6 animate-spin text-purple-400" />
      </div>
    );
  }

  if (!role) {
    const changePassword = (update: (previous: string) => string) => {
      setLoginError('');
      setPassword(update);
    };
    const keyStyle = 'h-12 w-full rounded-xl border border-white/[0.12] bg-white/[0.055] text-xl font-medium tabular-nums text-white hover:bg-white/[0.12] active:bg-white/20 focus-visible:ring-2 focus-visible:ring-indigo-300 sm:h-14';
    return (
      <main
        className="min-h-[100dvh] w-full bg-[#080915] px-4 py-4 text-white sm:py-8"
        style={{ backgroundImage: 'radial-gradient(ellipse at 50% 0%, #252044 0%, transparent 60%)' }}
      >
        <div className="mx-auto flex min-h-[calc(100dvh-2rem)] max-w-[25rem] items-center sm:min-h-[calc(100dvh-4rem)]">
          <section aria-labelledby="admin-login-title" className="w-full rounded-[1.65rem] border border-white/10 bg-[#101122]/95 px-5 py-5 shadow-2xl shadow-black/50 sm:px-7 sm:py-6">
            <header className="mb-4 flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-indigo-300/20 bg-indigo-400/10">
                <img src="/lovable-uploads/5ae7ab3a-8c2b-4cbe-9d1d-322b4912ca63.png" alt="" className="h-7 w-7 object-contain" />
              </div>
              <div>
                <p className="text-xs font-medium text-indigo-200/75">Artist Node</p>
                <h1 id="admin-login-title" className="text-xl font-semibold text-white">Admin access</h1>
              </div>
            </header>

            <form onSubmit={handleLogin} className="space-y-3" aria-busy={submitting}>
              {useKeyboard ? (
                <div className="space-y-1.5">
                  <label htmlFor="admin-password" className="text-sm text-white/75">Admin password</label>
                  <Input id="admin-password" type="password" autoComplete="current-password" autoFocus
                    value={password} disabled={submitting} onChange={(e) => changePassword(() => e.target.value)}
                    className="h-12 rounded-xl border-white/15 bg-black/20 text-base text-white"
                  />
                </div>
              ) : (
                <>
                  <p className="text-sm text-white/70">Enter your PIN to open the dashboard.</p>
                  <div className="flex min-h-12 items-center justify-center gap-3 rounded-xl border border-indigo-300/15 bg-black/25 px-3" role="status">
                    <span className="sr-only">{password.length} {password.length === 1 ? 'digit' : 'digits'} entered</span>
                    <span aria-hidden="true" className="flex items-center gap-3">
                      {Array.from({ length: 4 }, (_, i) => (
                        <span key={i} className={i < password.length
                          ? 'h-2.5 w-2.5 rounded-full bg-indigo-200'
                          : 'h-2.5 w-2.5 rounded-full border border-white/35'} />
                      ))}
                      {password.length > 4 && <span className="text-xs text-indigo-200">+{password.length - 4}</span>}
                    </span>
                  </div>
                  <div role="group" aria-label="PIN keypad" className="grid grid-cols-3 gap-2">
                    {'123456789'.split('').map(digit => (
                      <Button key={digit} variant="ghost" type="button" className={keyStyle} disabled={submitting}
                        onClick={() => changePassword(previous => (previous + digit).slice(0, 12))}>{digit}</Button>
                    ))}
                    <Button variant="ghost" type="button" className={keyStyle + ' text-sm'} disabled={submitting || !password}
                      onClick={() => changePassword(() => '')}>Clear</Button>
                    <Button variant="ghost" type="button" className={keyStyle} disabled={submitting}
                      onClick={() => changePassword(previous => (previous + '0').slice(0, 12))}>0</Button>
                    <Button variant="ghost" type="button" className={keyStyle} aria-label="Delete last digit" disabled={submitting || !password}
                      onClick={() => changePassword(previous => previous.slice(0, -1))}><Delete size={20} aria-hidden="true" /></Button>
                  </div>
                </>
              )}

              {loginError && <p role="alert" className="rounded-lg border border-rose-300/20 bg-rose-400/10 px-3 py-2 text-sm text-rose-200">{loginError}</p>}
              <Button type="submit" disabled={submitting || !password}
                className="h-12 w-full rounded-xl bg-indigo-500 font-semibold text-white hover:bg-indigo-400 focus-visible:ring-indigo-200 disabled:opacity-50">
                {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Lock className="mr-2 h-4 w-4" aria-hidden="true" />}
                {submitting ? 'Signing in…' : 'Unlock admin'}
              </Button>
              <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs text-white/65">
                <Link to="/" className="inline-flex min-h-11 items-center gap-1.5 rounded-sm hover:text-white focus-visible:outline focus-visible:outline-indigo-300">
                  <ArrowLeft size={14} aria-hidden="true" /> Back to player
                </Link>
                <button type="button" disabled={submitting} className="inline-flex min-h-11 items-center gap-1.5 rounded-sm hover:text-white focus-visible:outline focus-visible:outline-indigo-300"
                  onClick={() => { changePassword(() => ''); setUseKeyboard(!useKeyboard); }}>
                  <Keyboard size={14} aria-hidden="true" /> {useKeyboard ? 'Use keypad' : 'Use keyboard'}
                </button>
              </div>
            </form>
          </section>
        </div>
      </main>
    );
  }

  if (role === 'demo') return <AdminDemo />;
  return <>{children}</>;
};

export default AdminGuard;
