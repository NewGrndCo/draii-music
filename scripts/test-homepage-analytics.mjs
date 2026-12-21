// Standalone local regression test; needs an optional PGlite installation.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/homepageAnalytics.ts', import.meta.url), 'utf8');
const emitted = ts.transpileModule(source.replace(/^import.*\n/gm, ''), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { classifyHomepageSource } = await import('data:text/javascript,' + encodeURIComponent(emitted));
assert.equal(classifyHomepageSource('', 'https://l.instagram.com/'), 'instagram_referrer');
assert.equal(classifyHomepageSource('', 'https://www.instagram.com/'), 'instagram_referrer');
assert.equal(classifyHomepageSource('', 'https://instagram.com.evil.example/'), 'unattributed');
assert.equal(classifyHomepageSource('', 'https://example.com/instagram.com'), 'unattributed');
assert.equal(classifyHomepageSource('?utm_source=Instagram', ''), 'instagram_tag');
assert.equal(classifyHomepageSource('?utm_source=notinstagram', ''), 'unattributed');
assert.equal(classifyHomepageSource('?utm_source=instagram', 'https://instagram.com', 'dashboard_qr'), 'dashboard_qr');

const edgeSource = await readFile(new URL('../supabase/functions/homepage-analytics/index.ts', import.meta.url), 'utf8');
const edge = ts.transpileModule(edgeSource.replace(/^import.*\n/gm, ''), {
  compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { runInNewContext } = await import('node:vm');
let handler;
const rpc = [];
runInNewContext(edge, {
  Response, console,
  Deno: { env: { get: () => 'fixture' }, serve: (fn) => { handler = fn; } },
  createClient: () => ({ rpc: async (...args) => { rpc.push(args); return { error: null }; } }),
});
const sessionId = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const songId = '11111111-1111-4111-a111-111111111111';
const playId = 'cccccccc-cccc-4ccc-accc-cccccccccccc';
const request = (event, origin = 'https://draiirynell.com', method = 'POST') => new Request('https://fixture.invalid', {
  method, headers: { Origin: origin }, ...(method === 'POST' ? { body: JSON.stringify({ sessionId, source: 'instagram_referrer', ...event }) } : {}),
});
assert.equal((await handler(request({}, 'https://deploy-preview.invalid'))).status, 403);
assert.equal((await handler(request({}, 'https://draiirynell.com', 'OPTIONS'))).headers.get('access-control-allow-origin'), 'https://draiirynell.com');
assert.equal((await handler(request({ event: 'anything' }))).status, 400);
assert.equal((await handler(request({ event: 'impression', mode: 'unknown' }))).status, 400);
assert.equal((await handler(request({ event: 'start', songId, playId: 'wrong' }))).status, 400);
assert.equal((await handler(request({ event: 'duration', songId, playId, seconds: -3 }))).status, 400);
assert.equal((await handler(request({ event: 'start', songId, playId, mode: 'instagram' }))).status, 204);
assert.equal((await handler(request({ event: 'duration', songId, playId, seconds: 12.7, mode: 'instagram' }))).status, 204);
assert.equal(rpc.length, 2);
assert.equal(rpc[0][0], 'record_homepage_analytics');
assert.equal(rpc[0][1].p_kind, 'start');
assert.equal(rpc[0][1].p_event_key, rpc[1][1].p_event_key);
assert.equal(rpc[1][1].p_seconds, 12);
console.log('PASS: 7 source-classifier and 13 edge request assertions (simulated Deno handler).');

if (!process.argv[2]) {
  console.log('Supply the absolute PGlite module file for DB tests.');
  process.exit(0);
}
const { pathToFileURL } = await import('node:url');
const { PGlite } = await import(pathToFileURL(process.argv[2]).href);
const db = new PGlite();
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create table songs (id uuid primary key, hidden boolean not null, file_path text);
    grant select on songs to service_role;
    insert into songs values
      ('11111111-1111-4111-a111-111111111111', false, 'published.mp3'),
      ('22222222-2222-4222-a222-222222222222', true, 'hidden.mp3');
  `);
  const sql = await readFile(new URL('../supabase/migrations/20261221224355_homepage_analytics.sql', import.meta.url), 'utf8');
  await db.exec(sql);
  const A = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
  const B = 'bbbbbbbb-bbbb-4bbb-abbb-bbbbbbbbbbbb';
  const C = 'cccccccc-cccc-4ccc-accc-cccccccccccc';
  const D = 'dddddddd-dddd-4ddd-addd-dddddddddddd';
  const SONG = '11111111-1111-4111-a111-111111111111';
  const HIDDEN = '22222222-2222-4222-a222-222222222222';
  const record = (session, source, kind, key = kind, mode = null, song = null, seconds = 0) =>
    db.query('select public.record_homepage_analytics($1,$2,$3,$4,$5,$6,$7)',
      [session, source, kind, key, mode, song, seconds]);
  const report = async () => (await db.query("select public.homepage_analytics_report(now()-interval '30 days') as report")).rows[0].report;

  for (const role of ['anon', 'authenticated']) {
    await db.exec('set role ' + role);
    await assert.rejects(() => record(A, 'instagram_referrer', 'visit'), /permission denied/);
    await assert.rejects(() => report(), /permission denied/);
    await assert.rejects(() => db.query('select * from public.homepage_analytics_sessions'), /permission denied/);
    await assert.rejects(() => db.query('select * from public.homepage_analytics_events'), /permission denied/);
  }
  await db.exec('set role service_role');
  const empty = await report();
  assert.equal(empty.sessions, 0);
  assert.equal(empty.modes.instagram.seconds, 0);
  await record(A, 'instagram_referrer', 'visit');
  await record(A, 'unattributed', 'visit'); // first touch stays Instagram
  await record(A, 'instagram_referrer', 'impression', 'impression:instagram', 'instagram');
  await record(A, 'instagram_referrer', 'impression', 'impression:instagram', 'instagram');
  await record(A, 'instagram_referrer', 'selection', 'selection:one', 'instagram', SONG);
  await record(A, 'instagram_referrer', 'selection', 'selection:one', 'instagram', SONG);
  await record(A, 'instagram_referrer', 'start', 'play:one', 'instagram', SONG, 18);
  await record(A, 'instagram_referrer', 'start', 'play:one', 'instagram', SONG, 8);
  await record(A, 'instagram_referrer', 'start', 'play:one', 'instagram', SONG, 25);
  await record(B, 'instagram_tag', 'visit');
  await record(B, 'instagram_tag', 'impression', 'impression:next_up', 'next_up');
  // A selection is not a playback conversion.
  await record(B, 'instagram_tag', 'selection', 'selection:two', 'next_up', SONG);
  await record(C, 'dashboard_qr', 'start', 'play:three', null, SONG);
  // Hidden tracks cannot create a session or a playback event.
  await record(D, 'unattributed', 'start', 'play:four', 'next_up', HIDDEN);
  assert.deepEqual(await report(), {
    sessions: 3, listenerSessions: 2, instagramSessions: 2, instagramReferrers: 1,
    instagramTagged: 1, instagramListenerSessions: 1,
    modes: {
      instagram: { impressions: 1, selections: 1, starts: 1, seconds: 25 },
      next_up: { impressions: 1, selections: 1, starts: 0, seconds: 0 },
    },
  });
  console.log('PASS: PostgreSQL role boundaries, migration, first-touch source, deduplication, cumulative duration, hidden tracks and conversion.');
} finally {
  await db.close();
}
