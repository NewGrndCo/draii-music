import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import handler, { sitemapPaths } from '../netlify/edge-functions/catalog-sitemap.ts';
import { supabaseUrl } from '../netlify/song-preview-config.ts';

const today = '2026-12-20';
const song = { id: 'song-id', slug: 'public-song', file_path: 'public.mp3', hidden: false, release_date: null };
const track = { hidden: false, song };
const release = { id: 'release-id', slug: 'public-project', status: 'published', visibility: 'public', release_date: '2024-10-01', release_tracks: [track] };

test('only publicly visible, published and playable release routes are exposed', () => {
  const hid = { ...track, song: { ...song, slug: 'hidden-song', hidden: true } };
  const unavailable = { ...track, song: { ...song, slug: 'unavailable-song', file_path: null } };
  const future = { ...track, song: { ...song, slug: 'future-song', release_date: '2099-01-01' } };
  const unsafe = { ...track, song: { ...song, id: '<x>', slug: '<x>' } };
  assert.deepEqual(sitemapPaths([
    { ...release, release_tracks: [track, track, hid, unavailable, future, unsafe, { ...track, hidden: true }] },
    { ...release, slug: 'private-release', visibility: 'private' },
    { ...release, slug: 'draft-release', status: 'draft' },
    { ...release, slug: 'future-release', release_date: '2099-01-01' },
    { ...release, slug: 'empty-release', release_tracks: [hid] },
  ], today), ['/', '/release/public-project', '/track/public-song']);
});

test('serves XML and preserves static fallback on catalog failure', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async url => {
    const actual = new URL(url);
    assert.equal(actual.origin, new URL(supabaseUrl).origin);
    assert.equal(actual.searchParams.get('status'), 'eq.published');
    assert.equal(actual.searchParams.get('visibility'), 'eq.public');
    return Response.json([release]);
  });
  const request = new Request('https://draiirynell.com/sitemap.xml');
  const result = await handler(request);
  assert.match(result.headers.get('content-type'), /^application\/xml/);
  assert.match(await result.text(), /<loc>https:\/\/draiirynell.com\/track\/public-song<\/loc>/);
  mock.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  assert.equal(await handler(request), undefined);
  assert.match(readFileSync(new URL('../public/sitemap.xml', import.meta.url), 'utf8'), /<loc>https:\/\/draiirynell.com\/<\/loc>/);
});
