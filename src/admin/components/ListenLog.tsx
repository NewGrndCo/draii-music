import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Clock, Globe2, Music2, Search, X } from 'lucide-react';
import { flagEmoji, toCountryCode, countryName } from '../lib/countries';

type Listen = {
  song_id?: string | null;
  country?: string | null;
  region?: string | null;
  city?: string | null;
  device?: string | null;
  source?: string | null;
  created_at?: string;
};

type Song = { id: string; title?: string; artist?: string };
type Range = 'day' | 'week' | 'ytd' | 'all';
const RANGES: { id: Range; label: string }[] = [
  { id: 'day', label: 'Today' },
  { id: 'week', label: 'Last 7 days' },
  { id: 'ytd', label: 'Year to date' },
  { id: 'all', label: 'All loaded' },
];
const PAGE_SIZE = 10;

const cutoff = (range: Range) => {
  const now = new Date();
  if (range === 'day') return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (range === 'week') return now.getTime() - 7 * 86400000;
  if (range === 'ytd') return new Date(now.getFullYear(), 0, 1).getTime();
  return -Infinity;
};

const localTime = new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});
const inputClass = 'min-h-10 w-full rounded-lg border border-white/15 bg-[#211b2b] px-3 text-sm text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-300';
const pageButton = 'inline-flex min-h-9 items-center gap-1 rounded-lg border border-white/15 px-2.5 text-xs text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-300 disabled:opacity-40';

const ListenLog: React.FC<{ listens: Listen[]; songs: Song[] }> = ({ listens, songs }) => {
  const [range, setRange] = useState<Range>('week');
  const [query, setQuery] = useState('');
  const [device, setDevice] = useState('');
  const [page, setPage] = useState(1);
  const rows = useMemo(() => {
    const songMap = new Map(songs.map((song) => [song.id, song]));
    return listens.map((listen, index) => {
      const song = listen.song_id ? songMap.get(listen.song_id) : undefined;
      const code = toCountryCode(listen.country);
      const location = [listen.city, listen.region, code ? countryName(code) : listen.country]
        .filter(Boolean).join(', ');
      const device = listen.device?.trim().toLowerCase() || 'unknown';
      const time = Date.parse(listen.created_at || '');
      return {
        index, song, code, device, location, time, source: listen.source?.trim() || '',
        search: [song?.title, song?.artist, location, code, device, listen.source].join(' ').toLocaleLowerCase(),
      };
    }).sort((a, b) => (Number.isFinite(b.time) ? b.time : -Infinity) - (Number.isFinite(a.time) ? a.time : -Infinity));
  }, [listens, songs]);

  const devices = useMemo(() => [...new Set(rows.map((row) => row.device))].sort(), [rows]);
  const filtered = useMemo(() => {
    const start = cutoff(range);
    const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter((row) => (range === 'all' || row.time >= start) &&
      (!device || row.device === device) && terms.every((term) => row.search.includes(term)));
  }, [rows, range, query, device]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const activePage = Math.min(page, totalPages);
  const offset = (activePage - 1) * PAGE_SIZE;
  const number = (value: number) => value.toLocaleString();
  const filteredByFields = Boolean(query || device);
  const clearFields = () => { setQuery(''); setDevice(''); setPage(1); };

  return (
    <section aria-labelledby="listen-log-title" className="admin-glass rounded-2xl p-3 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id="listen-log-title" className="font-display text-base font-semibold flex items-center gap-2">
            <Clock aria-hidden="true" className="h-4 w-4 text-purple-300" /> Listen log
          </h3>
          <p className="mt-1 text-xs text-white/55">
            Recorded events, newest first. Search within {number(listens.length)} loaded {listens.length === 1 ? 'event' : 'events'}, not your all-time play count.
          </p>
        </div>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_9rem]">
        <label className="relative">
          <span className="sr-only">Search listen log</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-white/50" />
          <input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }}
            placeholder="Search track, location, or source" className={inputClass + ' pl-9'} />
        </label>
        <label>
          <span className="sr-only">Listen date range</span>
          <select value={range} onChange={(event) => { setRange(event.target.value as Range); setPage(1); }} className={inputClass}>
            {RANGES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>
        <label>
          <span className="sr-only">Listen device</span>
          <select value={device} onChange={(event) => { setDevice(event.target.value); setPage(1); }} className={inputClass}>
            <option value="">All devices</option>
            {devices.map((option) => <option key={option} value={option}>{option.charAt(0).toUpperCase() + option.slice(1)}</option>)}
          </select>
        </label>
      </div>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-1 py-1 text-xs text-white/60">
        <p role="status">
          {filtered.length
            ? `Showing ${number(offset + 1)}–${number(Math.min(offset + PAGE_SIZE, filtered.length))} of ${number(filtered.length)} ${filtered.length === 1 ? 'event' : 'events'}`
            : 'No matching events'}
        </p>
        {filteredByFields && <button type="button" onClick={clearFields} className={pageButton}>
          <X aria-hidden="true" className="h-3.5 w-3.5" /> Clear search and device
        </button>}
      </div>
      {filtered.length === 0 ? (
        <p className="rounded-xl border border-white/10 py-6 text-center text-sm text-white/60">
          {filteredByFields ? 'Try a different search or device.' : 'No listens in this date range. Try All loaded.'}
        </p>
      ) : (
        <ul aria-label="Recorded listen events" className="space-y-1.5">
          {filtered.slice(offset, offset + PAGE_SIZE).map((row) => (
            <li key={row.index} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-lg border border-white/5 bg-white/[0.03] px-3 py-2.5 text-xs">
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Music2 aria-hidden="true" className="h-3 w-3 shrink-0 text-purple-300" />
                  <span className="truncate font-medium text-white/90">{row.song?.title || 'Track unavailable'}</span>
                  {row.song?.artist && <span className="hidden truncate text-white/55 sm:inline">· {row.song.artist}</span>}
                </div>
                <div className="mt-1 flex min-w-0 items-center gap-1 text-white/60">
                  {row.code ? <span aria-hidden="true">{flagEmoji(row.code)}</span> : <Globe2 aria-hidden="true" className="h-3 w-3 shrink-0" />}
                  <span className="truncate">{row.location || 'Location unknown'}</span>
                </div>
              </div>
              <div className="min-w-0 max-w-[8rem] text-right text-white/60">
                {Number.isFinite(row.time) ? <time className="tabular-nums" dateTime={new Date(row.time).toISOString()}>{localTime.format(row.time)}</time> : <span>Time unknown</span>}
                <div className="mt-1 truncate text-[11px]">{row.device === 'unknown' ? 'Device unknown' : row.device}{row.source && ` · ${row.source}`}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {totalPages > 1 && <nav aria-label="Listen log pagination" className="mt-3 flex items-center justify-between gap-2">
        <button type="button" className={pageButton} disabled={activePage === 1} onClick={() => setPage(activePage - 1)}>
          <ChevronLeft aria-hidden="true" className="size-3.5" /> Previous
        </button>
        <span className="text-center text-xs text-white/65">Page {number(activePage)} of {number(totalPages)}</span>
        <button type="button" className={pageButton} disabled={activePage === totalPages} onClick={() => setPage(activePage + 1)}>
          Next <ChevronRight aria-hidden="true" className="size-3.5" />
        </button>
      </nav>}
    </section>
  );
};

export default ListenLog;
