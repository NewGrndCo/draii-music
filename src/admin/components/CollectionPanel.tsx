import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { ComponentProps } from 'react';

import { inputStyle, outlineStyle } from '../lib/collection';

export function CollectionField({ label, id, ...props }: ComponentProps<typeof Input> & { label: string; id: string }) {
  return <div className="min-w-0 space-y-1.5"><Label htmlFor={id}>{label}</Label><Input {...props} id={id} className={inputStyle} /></div>;
}

export function FilterBar<T extends string>({ filters, value, onChange, label }: {
  filters: { value: T; label: string; count: number }[]; value: T; onChange: (value: T) => void; label: string;
}) {
  return <div role="group" aria-label={label} className="flex flex-wrap gap-2">
    {filters.map((filter) => <button type="button" key={filter.value} aria-pressed={value === filter.value}
      onClick={() => onChange(filter.value)}
      className={`rounded-lg border px-3 py-2 text-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-400 ${value === filter.value ? 'border-purple-300/40 bg-purple-500/20 text-white' : 'border-white/10 text-white/75 hover:bg-white/10'}`}>
      {filter.label} <span className="ml-1 text-xs text-white/65">{filter.count}</span>
    </button>)}
  </div>;
}

export function CollectionState({ loading, error, empty, onRetry }: {
  loading: boolean; error: string | null; empty: string; onRetry: () => void;
}) {
  return <div className="admin-glass rounded-2xl p-8 text-center text-sm text-white/70" role={error ? 'alert' : 'status'}>
    {loading ? <><Loader2 aria-hidden className="mx-auto mb-2 h-5 w-5 animate-spin" />Loading…</> :
      error ? <><p>{error}</p><Button variant="outline" className={`mt-3 ${outlineStyle}`} onClick={onRetry}>Try again</Button></> : empty}
  </div>;
}
