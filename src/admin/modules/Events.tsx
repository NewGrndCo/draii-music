import { useEffect, useState } from 'react';
import { CalendarDays, ExternalLink, Loader2, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { CollectionField, CollectionState, FilterBar } from '../components/CollectionPanel';
import { actionStyle, errorMessage, inputStyle, outlineStyle, webUrl } from '../lib/collection';
import { adminList, adminInsert, adminUpdate, adminDelete } from '../lib/api';
import { toast } from 'sonner';

interface EventRow {
  id: string;
  title: string;
  event_date: string;
  event_time: string | null;
  location: string | null;
  ticket_url: string | null;
  status: 'active' | 'expired';
}
type EventFilter = 'upcoming' | 'past' | 'hidden' | 'all';
const newEvent = { title: '', event_date: '', event_time: '', location: '', ticket_url: '', status: 'active' as EventRow['status'] };

function dateLabel(date: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
}

export default function Events() {
  const [rows, setRows] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<EventFilter>('upcoming');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<EventRow | 'new' | null>(null);
  const [draft, setDraft] = useState(newEvent);
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    setLoading(true);
    setError(null);
    adminList<EventRow>('events').then(setRows)
      .catch(() => setError('Could not load events.'))
      .finally(() => setLoading(false));
  };
  useEffect(refresh, []);
  const today = new Date().toISOString().slice(0, 10); // Matches the public events query.
  const group = (row: EventRow) => row.status !== 'active' ? 'hidden' : row.event_date < today ? 'past' : 'upcoming';
  const upcoming = rows.filter((r) => group(r) === 'upcoming').sort((a, b) => a.event_date.localeCompare(b.event_date));
  const filters = ([
    { value: 'upcoming', label: 'Upcoming' }, { value: 'past', label: 'Past' },
    { value: 'hidden', label: 'Hidden' }, { value: 'all', label: 'All events' },
  ] as const).map((f) => ({ ...f, count: f.value === 'all' ? rows.length : rows.filter((row) => group(row) === f.value).length }));
  const visible = rows.filter((row) => (filter === 'all' || group(row) === filter)
    && `${row.title} ${row.location || ''}`.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => {
      const direction = filter === 'past' ? -1 : 1;
      return direction * (a.event_date.localeCompare(b.event_date) || (a.event_time || '').localeCompare(b.event_time || ''));
    });

  function edit(row: EventRow | 'new') {
    setEditing(row);
    setDraft(row === 'new' ? newEvent : {
      title: row.title, event_date: row.event_date, event_time: row.event_time?.slice(0, 5) || '',
      location: row.location || '', ticket_url: row.ticket_url || '', status: row.status,
    });
  }

  async function save() {
    if (!editing || busy) return;
    if (!draft.title.trim() || !draft.event_date) { toast.error('Enter a title and date.'); return; }
    const ticket = webUrl(draft.ticket_url);
    if (draft.ticket_url.trim() && !ticket) { toast.error('Use a full http or https ticket URL.'); return; }
    const payload = {
      title: draft.title.trim(), event_date: draft.event_date, event_time: draft.event_time || null,
      location: draft.location.trim() || null, ticket_url: ticket, status: draft.status,
    };
    setBusy(true);
    try {
      const row = editing === 'new' ? await adminInsert<EventRow>('events', payload) : await adminUpdate<EventRow>('events', editing.id, payload);
      setRows((current) => editing === 'new' ? [row, ...current] : current.map((r) => r.id === row.id ? row : r));
      setFilter(group(row));
      setSearch('');
      setEditing(null);
      toast.success(editing === 'new' ? 'Event added' : 'Event saved');
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  }

  async function remove(row: EventRow) {
    if (busy || !confirm(`Delete “${row.title}”? This cannot be undone.`)) return;
    setBusy(true);
    try {
      await adminDelete('events', row.id);
      setRows((current) => current.filter((r) => r.id !== row.id));
      toast.success('Event deleted');
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(240px,0.42fr)]">
      <section className="min-w-0 space-y-4" aria-label="Manage events">
        <div className="admin-glass rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="text-lg font-semibold">Show calendar</h2><p className="mt-1 text-sm text-white/65">Track dates, edit ticket links, or hide a listing without deleting it.</p></div>
            <Button className={actionStyle} onClick={() => edit('new')} disabled={loading || !!error || busy}><Plus className="mr-2 h-4 w-4" /> Add event</Button>
          </div>
          <Input aria-label="Search events" placeholder="Search show or venue" value={search} onChange={(e) => setSearch(e.target.value)} className={inputStyle} />
          <FilterBar<EventFilter> filters={filters} value={filter} onChange={setFilter} label="Filter events" />
        </div>
        {loading || error || !visible.length ? <CollectionState loading={loading} error={error} empty={search.trim() ? 'No matching events.' : 'No events in this view.'} onRetry={refresh} /> :
          <div className="admin-glass divide-y divide-white/10 rounded-2xl">
            {visible.map((row) => <article key={row.id} className="flex flex-wrap items-center gap-3 p-4">
              <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl border border-purple-300/20 bg-purple-500/15">
                <span className="text-[11px] uppercase tracking-wider text-purple-200">{dateLabel(row.event_date, { month: 'short' })}</span>
                <span className="text-lg font-semibold leading-none">{dateLabel(row.event_date, { day: 'numeric' })}</span>
              </div>
              <div className="min-w-0 flex-[1_1_180px]"><p className="break-words font-medium">{row.title}</p>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-white/65">
                  <span>{dateLabel(row.event_date, { dateStyle: 'medium' })}{row.event_time ? ` · ${row.event_time.slice(0, 5)} local` : ''}</span>
                  {row.location && <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5 shrink-0" />{row.location}</span>}
                </div>
              </div>
              <span className="rounded-full border border-white/15 px-2.5 py-1 text-xs capitalize text-white/80">{group(row)}</span>
              {webUrl(row.ticket_url) && <a href={webUrl(row.ticket_url)!} target="_blank" rel="noopener noreferrer" aria-label={`Tickets: ${row.title}`} className="inline-flex items-center gap-1 rounded-md px-2 py-2 text-sm text-purple-200 hover:bg-white/10">Tickets <ExternalLink className="h-3.5 w-3.5" /></a>}
              <Button size="icon" variant="ghost" onClick={() => edit(row)} aria-label={`Edit ${row.title}`} disabled={busy}><Pencil className="h-4 w-4" /></Button>
              <Button size="icon" variant="ghost" onClick={() => remove(row)} aria-label={`Delete ${row.title}`} disabled={busy} className="text-rose-300"><Trash2 className="h-4 w-4" /></Button>
            </article>)}
          </div>}
      </section>
      <aside className="admin-glass-strong self-start rounded-2xl p-4 sm:p-5" aria-label="Upcoming events preview">
        <span className="text-xs uppercase tracking-widest text-white/55">Public lineup</span>
        <h2 className="mb-1 mt-1 flex items-center gap-2 font-semibold"><CalendarDays className="h-4 w-4 text-purple-300" /> Upcoming events</h2>
        <p className="mb-4 text-xs text-white/65">Up to six visible dates, soonest first.</p>
        {loading || error ? <p className="text-sm text-white/65">Preview unavailable while events load.</p> : !upcoming.length ?
          <p className="text-sm text-white/65">No upcoming events are published.</p> : <ol className="space-y-2">{upcoming.slice(0, 6).map((row) =>
            <li key={row.id} className="admin-gradient-soft-bg rounded-xl border border-white/10 p-3">
              <p className="text-xs text-purple-200">{dateLabel(row.event_date, { month: 'short', day: 'numeric' })}</p><p className="break-words font-medium">{row.title}</p>
              {row.location && <p className="break-words text-xs text-white/65">{row.location}</p>}
            </li>)}</ol>}
      </aside>
      <Dialog open={!!editing} onOpenChange={(open) => { if (!open && !busy) setEditing(null); }}>
        <DialogContent aria-describedby={undefined} className="!bg-[#20192c]">
          <DialogHeader><DialogTitle>{editing === 'new' ? 'Add an event' : 'Edit event'}</DialogTitle></DialogHeader>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <CollectionField id="event-title" label="Event title" value={draft.title} required onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <CollectionField id="event-date" label="Event date" type="date" value={draft.event_date} required onChange={(e) => setDraft({ ...draft, event_date: e.target.value })} />
              <CollectionField id="event-time" label="Local start time (optional)" type="time" value={draft.event_time} onChange={(e) => setDraft({ ...draft, event_time: e.target.value })} />
            </div>
            <CollectionField id="event-location" label="Venue or location" value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} />
            <CollectionField id="event-ticket" label="Ticket link" type="url" value={draft.ticket_url} placeholder="https://" onChange={(e) => setDraft({ ...draft, ticket_url: e.target.value })} />
            <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 p-3 text-sm">
              Show on site when upcoming
              <Switch className="data-[state=checked]:!bg-violet-600 data-[state=unchecked]:!bg-white/15" checked={draft.status === 'active'} onCheckedChange={(checked) => setDraft({ ...draft, status: checked ? 'active' : 'expired' })} />
            </label>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" className={outlineStyle} disabled={busy} onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" disabled={busy} className={actionStyle}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save event</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
