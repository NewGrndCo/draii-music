import { useEffect, useState } from 'react';
import { ExternalLink, ImageIcon, Loader2, Pencil, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { CollectionField, CollectionState, FilterBar } from '../components/CollectionPanel';
import { actionStyle, errorMessage, inputStyle, outlineStyle, webUrl } from '../lib/collection';
import { adminList, adminInsert, adminUpdate, adminDelete, adminUploadFile } from '../lib/api';
import { toast } from 'sonner';

interface MerchRow {
  id: string;
  name: string;
  description: string | null;
  price_cents: number;
  stock: number;
  image_url: string | null;
  external_url: string | null;
  active: boolean;
  sort_order: number;
}

type MerchFilter = 'all' | 'visible' | 'hidden' | 'low';
const newProduct = { name: '', description: '', price: '', stock: '0', image_url: '', external_url: '', sort_order: '0', active: true };
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const MAX_DB_INT = 2_147_483_647;

function ProductImage({ row, className }: { row: MerchRow; className: string }) {
  const image = webUrl(row.image_url);
  return <div className={`group relative flex shrink-0 items-center justify-center overflow-hidden bg-white/5 ${className}`}>
    <ImageIcon aria-hidden className="h-5 w-5 text-white/40" />
    {image && <img key={image} src={image} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-contain bg-[#191522]" onError={(e) => { e.currentTarget.hidden = true; }} />}
  </div>;
}

export default function Merch() {
  const [rows, setRows] = useState<MerchRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<MerchFilter>('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<MerchRow | 'new' | null>(null);
  const [draft, setDraft] = useState(newProduct);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    setLoading(true);
    setError(null);
    adminList<MerchRow>('merch').then(setRows).catch(() => setError('Could not load merchandise.')).finally(() => setLoading(false));
  };
  useEffect(refresh, []);

  const ordered = [...rows].sort((a, b) => a.sort_order - b.sort_order);
  const storefront = ordered.filter((row) => row.active);
  const match = (row: MerchRow, filter: MerchFilter) => filter === 'all'
    || (filter === 'visible' && row.active) || (filter === 'hidden' && !row.active)
    || (filter === 'low' && row.stock <= 3);
  const visible = ordered.filter((row) => match(row, filter) && `${row.name} ${row.description || ''}`.toLowerCase().includes(search.trim().toLowerCase()));
  const filters = ([
    { value: 'all', label: 'All products' }, { value: 'visible', label: 'Visible' },
    { value: 'hidden', label: 'Hidden' }, { value: 'low', label: 'Stock ≤ 3' },
  ] as const).map((f) => ({ ...f, count: rows.filter((r) => match(r, f.value)).length }));

  function edit(row: MerchRow | 'new') {
    setEditing(row);
    setImageFile(null);
    setDraft(row === 'new' ? newProduct : {
      name: row.name, description: row.description || '', price: (row.price_cents / 100).toFixed(2),
      stock: String(row.stock), image_url: row.image_url || '', external_url: row.external_url || '',
      sort_order: String(row.sort_order), active: row.active,
    });
  }

  async function save() {
    if (!editing || busy) return;
    if (!draft.name.trim()) { toast.error('Enter a product name.'); return; }
    const price = draft.price.trim();
    const priceCents = Math.round(Number(price || '0') * 100);
    const stock = Number(draft.stock);
    const order = Number(draft.sort_order);
    if ((price && !/^\d+(?:\.\d{1,2})?$/.test(price)) || !Number.isSafeInteger(priceCents) || priceCents < 0 || priceCents > MAX_DB_INT) {
      toast.error('Enter a valid price with up to two decimal places.'); return;
    }
    if (!draft.stock.trim() || !Number.isInteger(stock) || stock < 0 || stock > MAX_DB_INT ||
        !draft.sort_order.trim() || !Number.isInteger(order) || order < -MAX_DB_INT || order > MAX_DB_INT) {
      toast.error('Use whole numbers for stock and display order. Stock cannot be negative.'); return;
    }
    const external = webUrl(draft.external_url);
    const image = webUrl(draft.image_url);
    if ((draft.external_url.trim() && !external) || (!imageFile && draft.image_url.trim() && !image)) {
      toast.error('Use full http or https links.'); return;
    }
    setBusy(true);
    try {
      let imageUrl = image;
      if (imageFile) {
        const ext = imageFile.name.split('.').pop()?.toLowerCase();
        const safeExt = ext && /^[a-z0-9]{1,5}$/.test(ext) ? ext : 'img';
        imageUrl = await adminUploadFile('merch-images', `product-${crypto.randomUUID()}.${safeExt}`, imageFile);
        setImageFile(null);
        setDraft((current) => ({ ...current, image_url: imageUrl || '' }));
      }
      const payload = {
        name: draft.name.trim(), description: draft.description.trim() || null, price_cents: priceCents,
        stock, external_url: external, image_url: imageUrl, active: draft.active, sort_order: order,
      };
      const row = editing === 'new' ? await adminInsert<MerchRow>('merch', payload) : await adminUpdate<MerchRow>('merch', editing.id, payload);
      setRows((current) => editing === 'new' ? [row, ...current] : current.map((r) => r.id === row.id ? row : r));
      setFilter('all');
      setSearch('');
      setEditing(null);
      toast.success(editing === 'new' ? 'Product added' : 'Product saved');
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  }

  async function remove(row: MerchRow) {
    if (busy || !confirm(`Delete “${row.name}”? This cannot be undone.`)) return;
    setBusy(true);
    try {
      await adminDelete('merch', row.id);
      setRows((current) => current.filter((r) => r.id !== row.id));
      toast.success('Product deleted');
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(240px,0.42fr)]">
      <section className="min-w-0 space-y-4" aria-label="Manage merchandise">
        <div className="admin-glass rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="text-lg font-semibold">Merch catalog</h2><p className="mt-1 text-sm text-white/65">Manage drops, stock and the order fans see them.</p></div>
            <Button className={actionStyle} onClick={() => edit('new')} disabled={loading || !!error || busy}><Plus className="mr-2 h-4 w-4" /> Add product</Button>
          </div>
          <Input aria-label="Search merchandise" placeholder="Search product name or description" value={search} onChange={(e) => setSearch(e.target.value)} className={inputStyle} />
          <FilterBar<MerchFilter> filters={filters} value={filter} onChange={setFilter} label="Filter merchandise" />
        </div>
        {loading || error || !visible.length ? <CollectionState loading={loading} error={error} empty={search.trim() ? 'No matching products.' : 'No products in this view.'} onRetry={refresh} /> :
          <div className="grid gap-3 sm:grid-cols-2">
            {visible.map((row) => <article key={row.id} className="admin-glass flex min-w-0 flex-col gap-3 rounded-2xl p-4">
              <div className="flex items-start gap-3">
                <ProductImage row={row} className="h-16 w-16 rounded-lg border border-white/10" />
                <div className="min-w-0 flex-1">
                  <p className="break-words font-medium">{row.name}</p>
                  <p className="mt-1 text-sm text-purple-200">{money.format(row.price_cents / 100)}</p>
                  <p className="mt-1 text-xs text-white/65">Display order: {row.sort_order}</p>
                </div>
              </div>
              {row.description && <p className="line-clamp-2 break-words text-sm text-white/65">{row.description}</p>}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full border border-white/15 px-2 py-1 text-white/80">{row.active ? 'Visible' : 'Hidden'}</span>
                <span className={row.stock <= 3 ? 'text-amber-200' : 'text-white/70'}>{row.stock > 0 ? `${row.stock} in stock` : 'Out of stock'}</span>
                {!webUrl(row.external_url) && <span className="text-white/65">No checkout link</span>}
              </div>
              <div className="mt-auto flex gap-1 border-t border-white/10 pt-2">
                {webUrl(row.external_url) && <a href={webUrl(row.external_url)!} target="_blank" rel="noopener noreferrer" aria-label={`Open shop for ${row.name}`} className="mr-auto inline-flex items-center gap-1 rounded-md px-2 text-sm text-purple-200 hover:bg-white/10">Open shop <ExternalLink className="h-3.5 w-3.5" /></a>}
                <Button size="icon" variant="ghost" onClick={() => edit(row)} aria-label={`Edit ${row.name}`} disabled={busy} className="ml-auto"><Pencil className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" onClick={() => remove(row)} aria-label={`Delete ${row.name}`} disabled={busy} className="text-rose-300"><Trash2 className="h-4 w-4" /></Button>
              </div>
            </article>)}
          </div>}
      </section>
      <aside className="admin-glass-strong min-w-0 self-start rounded-2xl p-4 sm:p-5" aria-label="Public merch preview">
        <span className="text-xs uppercase tracking-widest text-white/55">Storefront preview</span>
        <h2 className="mb-1 mt-1 flex items-center gap-2 font-semibold"><ShoppingBag className="h-4 w-4 text-purple-300" /> Merch slider</h2>
        <p className="mb-4 text-xs text-white/65">Active products appear by display order. Stock is a tracking field; hide a product to remove it from the slider.</p>
        {loading || error ? <p className="text-sm text-white/65">Preview unavailable while merchandise loads.</p> : !storefront.length ?
          <p className="text-sm text-white/65">No products are visible on the site.</p> : <ol className="flex gap-2 overflow-x-auto pb-2">{storefront.slice(0, 12).map((row) =>
            <li key={row.id} className="admin-gradient-soft-bg min-w-28 max-w-28 overflow-hidden rounded-xl border border-white/10">
              <ProductImage row={row} className="aspect-square w-full" />
              <div className="p-2"><p className="truncate text-sm font-medium">{row.name}</p><p className="text-xs text-purple-200">{money.format(row.price_cents / 100)}</p></div>
            </li>)}</ol>}
      </aside>
      <Dialog open={!!editing} onOpenChange={(open) => { if (!open && !busy) setEditing(null); }}>
        <DialogContent aria-describedby={undefined} className="!bg-[#20192c]">
          <DialogHeader><DialogTitle>{editing === 'new' ? 'Add a product' : 'Edit product'}</DialogTitle></DialogHeader>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <CollectionField id="merch-name" label="Product name" value={draft.name} required onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            <div className="space-y-1.5"><Label htmlFor="merch-description">Description (internal)</Label><Textarea id="merch-description" rows={2} value={draft.description} className={inputStyle} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <CollectionField id="merch-price" label="Price (USD)" type="number" min={0} step="0.01" placeholder="0.00" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} />
              <CollectionField id="merch-stock" label="Stock" type="number" min={0} step={1} value={draft.stock} required onChange={(e) => setDraft({ ...draft, stock: e.target.value })} />
              <CollectionField id="merch-order" label="Display order" type="number" step={1} value={draft.sort_order} required onChange={(e) => setDraft({ ...draft, sort_order: e.target.value })} />
            </div>
            <p className="-mt-2 text-xs text-white/65">Lower display numbers appear first.</p>
            <CollectionField id="merch-shop" label="External checkout link" type="url" value={draft.external_url} placeholder="https://" onChange={(e) => setDraft({ ...draft, external_url: e.target.value })} />
            <CollectionField id="merch-img-url" label="Image link" type="url" value={draft.image_url} placeholder="https://" disabled={!!imageFile} onChange={(e) => setDraft({ ...draft, image_url: e.target.value })} />
            <CollectionField id="merch-img-file" label="Or upload an image" type="file" accept="image/*" onChange={(e) => {
              const file = e.target.files?.[0] || null;
              if (file && !file.type.startsWith('image/')) { toast.error('Choose an image file.'); e.target.value = ''; setImageFile(null); return; }
              setImageFile(file);
            }} />
            <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 p-3 text-sm">Show on site
              <Switch className="data-[state=checked]:!bg-violet-600 data-[state=unchecked]:!bg-white/15" checked={draft.active} onCheckedChange={(active) => setDraft({ ...draft, active })} />
            </label>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" className={outlineStyle} disabled={busy} onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" disabled={busy} className={actionStyle}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save product</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
