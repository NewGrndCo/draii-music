import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { ...cors, "Content-Type": "application/json" },
});

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return reply({}, 405);
  try {
    // Requests have a fixed, tiny shape. No session cookies, emails, raw IP or location stored here.
    const raw = await req.text();
    if (raw.length > 1200) return reply({}, 413);
    const b = JSON.parse(raw);
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } });
    if (b.op === "policy") {
      const r = await sb.from("ad_settings").select("enabled,track_interval").eq("id", "site").single();
      return r.error ? reply({}, 503) : reply(r.data);
    }
    if (typeof b.session !== "string" || !uuid.test(b.session)) return reply({}, 400);
    if (b.op === "offer") {
      const { data: c, error } = await sb.rpc("ad_reserve", { p_session: b.session });
      if (error) return reply({}, 503);
      if (!c) return reply({ ad: null });
      const asset = (bucket: string, path: string | null) => path
        ? sb.storage.from(bucket).createSignedUrl(path, 300).then(x => x.data?.signedUrl ?? null)
        : Promise.resolve(null);
      const [media, image] = await Promise.all([
        asset(c.format === "video" ? "sponsor-video" : "sponsor-audio", c.media_path),
        asset("sponsor-images", c.image_path),
      ]);
      if ((c.media_path && !media) || (c.image_path && !image)) {
        await sb.rpc("ad_measure", { p_session:b.session,p_delivery:c.delivery_id,p_event:"error",
          p_played:0,p_qualified:0,p_visible:0,p_audible:0 });
        return reply({ ad: null });
      }
      return reply({ ad: { id:c.delivery_id,sponsor:c.sponsor,title:c.title,format:c.format,
        duration:c.duration,media,image,clickUrl:c.click_url } });
    }
    if (b.op !== "event" || typeof b.id !== "string" || !uuid.test(b.id)
      || !["start","progress","click","complete","error","dismissed"].includes(b.event)) return reply({},400);
    const ms = (key: string) => Math.max(0, Math.min(60000, Math.floor(Number(b[key]) || 0)));
    const { data, error } = await sb.rpc("ad_measure", {
      p_session:b.session,p_delivery:b.id,p_event:b.event,p_played:ms("played"),
      p_qualified:ms("qualified"),p_visible:ms("visible"),p_audible:ms("audible"),
    });
    return error ? reply({ ok:false },503) : reply({ ok:!!data },data ? 200 : 409);
  } catch { return reply({},400); }
});
