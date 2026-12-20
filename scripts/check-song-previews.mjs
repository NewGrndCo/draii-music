import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import previewHandler from '../netlify/edge-functions/song-preview.ts';

const shell = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const site = 'https://draiirynell.com';
const base = 'https://metadata.test';
const releaseId = 'bd91ec64-ab2d-4f35-a481-d942e488e76a';
const song = {
  id: 'be91ec64-ab2d-4f35-a481-d942e488e76a',
  slug: 'overlap',
  title: 'Song & Co. "$&"',
  artist: 'Draii Rynell',
  thumbnail_path: 'covers/song art.webp',
  file_path: 'recordings.mp3',
  hidden: false,
};
const release = {
  id: releaseId,
  slug: 'overlap',
  title: 'The Project',
  primary_artist: 'Draii Rynell',
  cover_path: 'release-covers/project.jpg',
  visibility: 'public',
  status: 'published',
  release_tracks: [{ track_number: 1, disc_number: 1, hidden: false, song }],
};
const setup = (t, fixtures = {}) => {
  const seen = [];
  t.mock.method(globalThis, 'fetch', async (raw) => {
    const request = new URL(raw);
    assert(request.href.startsWith(`${base}/rest/v1/`));
    const table = request.pathname.split('/').at(-1);
    seen.push({ table, query: request.searchParams });
    const data = fixtures[table] ?? [];
    return Response.json(typeof data === 'function' ? data(request.searchParams) : data);
  });
  globalThis.Netlify = { env: { get: (key) => key.endsWith('_URL') ? base : 'fixture-public-key' } };
  return seen;
};
const context = { next: () => new Response(shell, { headers: { 'Content-Type': 'text/html', 'ETag': 'original-etag' } }) };
const preview = (path) => previewHandler(new Request(site + path), context);
const getMeta = (page, tag) => page.match(new RegExp(`<meta (?:name|property)="${tag}" content="([^"]*)"`))?.[1];

test('typed song share ships recording art with safe HTML and no duplicate OG image', async (t) => {
  const seen = setup(t, { songs: [song] });
  const result = await preview('/track/overlap');
  const body = await result.text();
  assert.equal(getMeta(body, 'og:image'), `${base}/storage/v1/object/public/song-art/covers/song%20art.webp`);
  assert.equal(getMeta(body, 'og:type'), 'music.song');
  assert.equal(getMeta(body, 'og:url'), site + '/track/overlap');
  assert.equal((body.match(/rel="canonical"/g) ?? []).length, 1);
  assert(body.includes(`rel="canonical" href="${site}/track/overlap"`));
  assert(!body.includes('website-structured-data'));
  assert(body.includes('<h1>Song &amp; Co.'));
  assert.equal(getMeta(body, 'twitter:image'), getMeta(body, 'og:image'));
  assert(body.includes('Song &amp; Co. &quot;$&amp;&quot;'));
  assert.equal((body.match(/property="og:image"/g) ?? []).length, 1);
  assert.equal(result.headers.get('etag'), null);
  assert.deepEqual(seen.map((item) => item.table), ['songs']);
});

test('typed release share does not resolve to a song with the same slug', async (t) => {
  const seen = setup(t, { songs: [song], releases: [release] });
  const body = await (await preview('/release/overlap')).text();
  assert.equal(getMeta(body, 'og:type'), 'music.album');
  assert.equal(getMeta(body, 'og:image'), `${base}/storage/v1/object/public/song-art/release-covers/project.jpg`);
  assert.equal(getMeta(body, 'og:url'), site + '/release/overlap');
  assert.deepEqual(seen.map((item) => item.table), ['releases']);
  assert.equal(seen[0].query.get('visibility'), 'eq.public');
  assert.equal(seen[0].query.get('status'), 'eq.published');
});

test('legacy short and query links still produce metadata in priority order', async (t) => {
  setup(t, { songs: (query) => query.get('slug') === 'eq.overlap' ? [song] : [], releases: [release] });
  assert.equal(getMeta(await (await preview('/overlap')).text(), 'og:type'), 'music.song');
  assert.equal(getMeta(await (await preview('/legacy-project')).text(), 'og:type'), 'music.album');
  assert.equal(getMeta(await (await preview('/?a=' + releaseId)).text(), 'og:url'), site + '/release/overlap');
  assert.equal(getMeta(await (await preview('/?s=overlap')).text(), 'og:url'), site + '/track/overlap');
});

test('private/draft releases, hidden songs and unsafe paths never surface metadata', async (t) => {
  const seen = setup(t, {
    songs: [{ ...song, hidden: true }],
    releases: (query) => [{ ...release, ...(query.get('slug') === 'eq.private' ? { visibility: 'private' } : { status: 'draft' }) }],
  });
  assert.equal(await preview('/track/hidden'), undefined);
  assert.equal(await preview('/release/private'), undefined);
  assert.equal(await preview('/release/draft'), undefined);
  assert.equal(await preview('/track/%ZZ'), undefined);
  assert.equal(await preview('/admin'), undefined);
  assert.equal(await preview('/'), undefined);
  assert.equal(seen.length, 3);
});

test('uses only public release art as fallback, and profile when needed', async (t) => {
  setup(t, {
    songs: [{ ...song, thumbnail_path: 'thumbnails/stale.png' }],
    release_tracks: [
      { release: { ...release, visibility: 'private', cover_path: 'release-covers/private.jpg' } },
      { release: { ...release, status: 'draft', cover_path: 'release-covers/draft.jpg' } },
    ],
    artist_profile: [{ default_cover_url: '/lovable-uploads/default.webp' }],
  });
  const body = await (await preview('/track/overlap')).text();
  assert.equal(getMeta(body, 'og:image'), site + '/lovable-uploads/default.webp');
});

test('crawler HEAD passes through without doing a metadata lookup', async (t) => {
  const seen = setup(t, { songs: [song] });
  const response = await previewHandler(new Request(site + '/track/overlap', { method: 'HEAD', headers: { 'User-Agent': 'Applebot' } }), context);
  assert.equal(response, undefined);
  assert.deepEqual(seen, []);
});

test('crawler GET receives authored release HTML on the route itself', async (t) => {
  setup(t, { releases: [release] });
  const response = await previewHandler(new Request(site + '/release/overlap', { headers: { 'User-Agent': 'Applebot' } }), context);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  const html = await response.text();
  assert.equal(getMeta(html, 'og:image'), `${base}/storage/v1/object/public/song-art/release-covers/project.jpg`);
});
