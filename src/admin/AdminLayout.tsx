import React, { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard, Music2, Users, Tag, BarChart3, CalendarDays,
  ShoppingBag, Settings, LogOut, ShieldCheck, Database,
  ChevronLeft, Mail, DollarSign, Megaphone, Clapperboard,
} from 'lucide-react';
import { ADMIN_TOKEN_KEY, adminList } from './lib/api';

interface Props {
  active: string;
  onChange: (key: string) => void;
  children: React.ReactNode;
  demo?: boolean;
}

const items = [
  { key: 'dashboard',   label: 'Dashboard',     icon: LayoutDashboard },
  { key: 'music',       label: 'Music',         icon: Music2 },
  { key: 'visualizer',  label: 'Visualizer',    icon: Clapperboard },
  { key: 'artists',     label: 'Artists',       icon: Users },
  { key: 'genres',      label: 'Genres',        icon: Tag },
  { key: 'analytics',   label: 'Analytics',     icon: BarChart3 },
  { key: 'revenue',     label: 'Revenue',       icon: DollarSign },
  { key: 'advertising', label: 'Advertising',   icon: Megaphone },
  { key: 'campaigns',   label: 'Campaigns',     icon: Megaphone },
  { key: 'events',      label: 'Events',        icon: CalendarDays },
  { key: 'merch',       label: 'Merch',         icon: ShoppingBag },
  { key: 'mailing',     label: 'Mailing',       icon: Mail },
  { key: 'settings',    label: 'Settings',      icon: Settings },
];

const StatusPill: React.FC<{ label: string; ok?: boolean; icon: React.ElementType }> = ({ label, ok = true, icon: Icon }) => (
  <div className="flex items-center gap-2 admin-glass rounded-full px-3 py-1.5 text-xs">
    <Icon className="h-3.5 w-3.5" style={{ color: ok ? 'hsl(var(--admin-success))' : 'hsl(var(--admin-warn))' }} />
    <span className="text-white/80">{label}</span>
    <span
      className="h-1.5 w-1.5 rounded-full"
      style={{ background: ok ? 'hsl(var(--admin-success))' : 'hsl(var(--admin-warn))', boxShadow: ok ? '0 0 8px hsl(var(--admin-success))' : '0 0 8px hsl(var(--admin-warn))' }}
    />
  </div>
);

const AdminLayout: React.FC<Props> = ({ active, onChange, children, demo = false }) => {
  const [stripeOk, setStripeOk] = useState(false);
  const [databaseOk, setDatabaseOk] = useState(false);
  useEffect(() => {
    if (demo) return;
    adminList<any>('artist_profile')
      .then((rows) => {
        setDatabaseOk(true);
        const link = (rows?.[0]?.stripe_payment_link || '').trim();
        setStripeOk(/^https?:\/\/.+/i.test(link));
      })
      .catch(() => { setDatabaseOk(false); setStripeOk(false); });
  }, [active, demo]);

  const handleLogout = () => {
    sessionStorage.removeItem(demo ? 'artist_demo_token' : ADMIN_TOKEN_KEY);
    window.location.reload();
  };

  return (
    <div
      data-admin
      className="min-h-screen w-full text-white relative"
      style={{
        background: `radial-gradient(1200px 600px at 10% -10%, hsl(var(--admin-purple) / 0.22), transparent 60%),
                     radial-gradient(900px 600px at 110% 10%, hsl(var(--admin-blue) / 0.18), transparent 60%),
                     radial-gradient(800px 500px at 50% 110%, hsl(var(--admin-cyan) / 0.10), transparent 60%),
                     hsl(var(--admin-bg))`,
      }}
    >
      <div className="flex min-h-screen">
        {/* Sidebar */}
        <aside className="hidden md:flex flex-col w-64 shrink-0 admin-glass-strong m-3 rounded-2xl p-4 sticky top-3 h-[calc(100vh-1.5rem)]">
          <div className="flex items-center gap-2 px-2 py-3">
            <div className="h-9 w-9 flex items-center justify-center">
              <img src="/lovable-uploads/5ae7ab3a-8c2b-4cbe-9d1d-322b4912ca63.png" alt="Draii" className="h-full w-full object-contain" />
            </div>
            <div>
              <div className="font-display font-semibold text-base leading-none">Draii Rynell</div>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mt-1">{demo ? 'Read-only demo' : 'Admin'}</div>
            </div>
          </div>
          <nav aria-label="Admin sections" className="mt-4 flex-1 min-h-0 overflow-y-auto space-y-1">
            {items.map(({ key, label, icon: Icon }) => {
              const isActive = active === key;
              return (
                <button
                  key={key}
                  onClick={() => onChange(key)}
                  aria-current={isActive ? "page" : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-300
                    ${isActive
                      ? 'admin-gradient-soft-bg text-white border-white/15'
                      : 'border-transparent text-white/65 hover:text-white hover:bg-white/5'}`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                  {isActive && <span className="ml-auto h-1.5 w-1.5 rounded-full admin-gradient-bg" />}
                </button>
              );
            })}
          </nav>
          <div className="pt-3 border-t border-white/5 space-y-1">
            <NavLink
              to="/"
              className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs text-white/55 hover:text-white hover:bg-white/5"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Back to player
            </NavLink>
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs text-white/55 hover:text-white hover:bg-white/5"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
          </div>
        </aside>

        {/* Main area */}
        <main className="flex-1 min-w-0 p-2 sm:p-3 md:p-6">
          {/* Header */}
          <header className="admin-glass-strong rounded-xl md:rounded-2xl px-3 md:px-6 py-3 md:py-4 flex flex-wrap items-center gap-2 md:gap-3 mb-3 md:mb-6">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <div className="md:hidden h-8 w-8 flex items-center justify-center shrink-0">
                <img src="/lovable-uploads/5ae7ab3a-8c2b-4cbe-9d1d-322b4912ca63.png" alt="Draii" className="h-full w-full object-contain" />
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-base md:text-2xl font-semibold leading-tight truncate">
                  <span className="admin-gradient-text">ArtistNode&nbsp;</span>
                  {active === 'music' ? <span>Music</span> : active === 'visualizer' ? <span>Visualizer</span> : <span className="text-white/85 hidden sm:inline">&nbsp;Dashboard</span>}
                </h1>
                <p className="text-[10px] md:text-xs text-white/50 mt-0.5 truncate">{demo ? 'Read-only demo · private data hidden' : 'Manage every surface of draiirynell.com in real time.'}</p>
              </div>
            </div>
            {demo && <button type="button" onClick={handleLogout} className="rounded-lg border border-white/20 px-3 py-2 text-xs md:hidden">Exit demo</button>}
            {!demo && <div className="hidden md:flex items-center gap-2">
              <StatusPill label="Database" ok={databaseOk} icon={Database} />
              <StatusPill label="Stripe" ok={stripeOk} icon={ShieldCheck} />
            </div>}
          </header>

          {/* Mobile tab bar */}
          <div className="md:hidden -mx-2 mb-3 sticky top-0 z-10 py-1 backdrop-blur-md">
            <div className="flex gap-1.5 px-2 overflow-x-auto scrollbar-hidden snap-x snap-mandatory">
              {items.map(({ key, label, icon: Icon }) => {
                const isActive = active === key;
                return (
                  <button
                    key={key}
                    onClick={() => onChange(key)}
                    aria-label={label}
                    aria-current={isActive ? "page" : undefined}
                    title={label}
                    className={`shrink-0 snap-start flex flex-col items-center justify-center gap-0.5 w-[64px] h-[56px] rounded-xl border active:scale-95 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-purple-300
                      ${isActive ? 'admin-gradient-bg border-white/20 text-white' : 'border-white/10 bg-white/5 text-white/70 hover:bg-white/10'}`}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    <span className="text-[10px] leading-none font-medium truncate max-w-[60px]">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-4 md:space-y-6">{children}</div>
        </main>
      </div>
    </div>
  );
};

export default AdminLayout;
