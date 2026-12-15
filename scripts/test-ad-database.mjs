// Use a disposable Postgres WASM instance, no production connection.
// Set PGLITE_MODULE to the installed package's dist/index.js or install it separately.
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
`);
const migrations = new URL('../supabase/migrations/',import.meta.url);
await db.exec(readFileSync(new URL(readdirSync(migrations).find(n=>n.endsWith('_sponsor_pilot.sql')),migrations),'utf8'));
await db.exec(readFileSync(new URL(readdirSync(migrations).find(n=>n.endsWith('_sponsor_art_clicks.sql')),migrations),'utf8'));
const s = '11111111-1111-1111-1111-111111111111';
const x = '22222222-2222-2222-2222-222222222222';
const scalar = async (sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
const offer = async (session=s)=>scalar('select public.ad_reserve($1)',[session]);
assert.equal(await offer(),null);
assert.equal(await scalar("select count(*)::int from storage.buckets where not public"),3);
assert.equal(await scalar("select has_table_privilege('anon','public.ad_deliveries','INSERT')"),false);
assert.equal(await scalar("select has_function_privilege('anon','public.ad_reserve(uuid)','EXECUTE')"),false);
assert.equal(await scalar("select has_function_privilege('service_role','public.ad_reserve(uuid)','EXECUTE')"),true);
assert.equal(await scalar("select count(*)::int from pg_class where relname like 'ad_%' and relrowsecurity"),4);
await db.exec(`
  update public.ad_settings set enabled=true,session_cap=2,cooldown_seconds=30;
  insert into public.ad_campaigns(sponsor,title,format,duration,enabled,image_path,priority,session_cap,starts_at,click_url) values
    ('Pilot sponsor','Test campaign','image',5,true,'fixture.png',5,1,now()-interval '1 day','https://example.test/'),
    ('Second sponsor','Second creative','image',3,true,'fixture2.png',4,2,now()-interval '1 day',null),
    ('Future sponsor','Future creative','image',3,true,'fixture3.png',10,2,now()+interval '1 day',null);
`);
const a=await offer();
assert.equal(a.title,'Test campaign');
assert.equal(await offer(),null,'cooldown');
const event = (name, played=0, visible=played, session=s, id=a.delivery_id) =>
  scalar("select public.ad_measure($1,$2,$3,$4,$4,$5,0)",[session,id,name,played,visible]);
assert.equal(await event('complete',5000),false,'cannot complete before start');
assert.equal(await event('start',0,0,x),false,'delivery is bound to session');
assert.equal(await event('click',0,0,x),false,'another session cannot record a click');
assert.equal(await event('click',5000,5000),true,'artwork can be clicked before playback');
const preStart = (await db.query("select started_at, played_ms, qualified_ms from public.ad_deliveries where id=$1",[a.delivery_id])).rows[0];
assert.deepEqual(preStart,{started_at:null,played_ms:0,qualified_ms:0},'click alone never produces a start or impression');
assert.equal(await event('start'),true);
assert.equal(await event('complete',5000),false,'cannot complete before enough wall time');
await db.query("update public.ad_deliveries set started_at=now()-interval '5 seconds' where id=$1",[a.delivery_id]);
assert.equal(await event('progress',3000,500),true);
let r=(await db.query("select * from public.ad_report(now()-interval '1 day', now()+interval '1 day')")).rows[0];
assert.equal(Number(r.qualified),0,'hidden image time does not qualify');
assert.equal(await event('click',3000,2000),true);
assert.equal(await event('click',3500,2500),true);
assert.equal(await event('complete',4900,4500),true);
assert.equal(await event('complete',4900,4500),false,'terminal events do not duplicate');
await db.query("update public.ad_sessions set last_offer=now()-interval '31 seconds' where id=$1",[s]);
const b=await offer();
assert.equal(b.title,'Second creative','campaign cap rotates selection');
await db.query("update public.ad_sessions set last_offer=now()-interval '31 seconds' where id=$1",[s]);
assert.equal(await offer(),null,'site cap');
r=(await db.query("select * from public.ad_report(now()-interval '1 day', now()+interval '1 day') where title='Test campaign'")).rows[0];
for(const k of ['offers','starts','qualified','completions','q25','q50','q75','clicks','sessions','visible_impressions']) assert.equal(Number(r[k]),1,k);
assert.equal(Number(r.audible_impressions),0);
assert.equal(Number(r.errors),0);
const gap = await db.query("select * from public.ad_report(now()-interval '3 days',now()-interval '2 days')");
assert.equal(gap.rows.length,0);
await db.exec("update public.ad_settings set enabled=false");
assert.equal(await offer(x),null,'global switch');
await db.close();
console.log('PASS: migration, private media buckets, role grants/RLS, schedule, priority, caps, session binding, elapsed-time guard, deduplication, viewability and reporting');
