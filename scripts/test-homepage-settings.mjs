// Run with the local path to @electric-sql/pglite/dist/index.js.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const { PGlite } = await import(pathToFileURL(process.argv[2]).href);
const db = new PGlite();
await db.exec(`
create role anon; create role authenticated; create role service_role bypassrls;
create table public.artist_profile (id int primary key, frontend_sections jsonb not null);
alter table public.artist_profile enable row level security;
create policy public_read on public.artist_profile for select using (true);
grant select, insert, update, delete on public.artist_profile to anon, authenticated, service_role;
insert into public.artist_profile values (1, '["next_up","about"]');
`);
await db.exec(await readFile(new URL('../supabase/migrations/20261221224349_homepage_music_section.sql', import.meta.url),'utf8'));
const a='11111111-aaaa-4444-8888-111111111111', b='22222222-bbbb-4444-8888-222222222222';
const rows = async () => (await db.query('select * from public.artist_profile')).rows[0];
for(const role of ['anon','authenticated']){
  await db.exec('set role '+role);
  assert.equal((await rows()).homepage_music_mode,'next_up');
  await assert.rejects(db.exec("update public.artist_profile set homepage_music_mode='instagram'"));
  await db.exec('reset role');
}
await db.exec('set role service_role');
await assert.rejects(db.exec("update public.artist_profile set homepage_music_mode='instagram'"));
await assert.rejects(db.exec("update public.artist_profile set homepage_music_mode='unknown'"));
await assert.rejects(db.exec("update public.artist_profile set instagram_song_ids=array[null::uuid]"));
await db.query('update public.artist_profile set homepage_music_mode=$1, instagram_song_ids=$2::uuid[]',['instagram',[b,a]]);
assert.deepEqual((await rows()).instagram_song_ids,[b,a]);
await db.exec("update public.artist_profile set homepage_music_mode='next_up'");
assert.deepEqual((await rows()).instagram_song_ids,[b,a]);
assert.deepEqual((await rows()).frontend_sections,['next_up','about']);
await db.exec("update public.artist_profile set homepage_music_mode='instagram'");
await db.exec('reset role; set role anon');
assert.equal((await rows()).homepage_music_mode,'instagram');assert.deepEqual((await rows()).instagram_song_ids,[b,a]);
await db.close();
console.log('Homepage settings: default, owner-mode writes, public read, public write denial, input validation, order and collection preservation passed.');
