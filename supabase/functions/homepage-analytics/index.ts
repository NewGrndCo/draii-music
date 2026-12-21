// Public, no credentials in browser beyond the public project key.
// CORS/origin gating excludes accidental preview traffic, not deliberate automation.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const ORIGIN = "https://draiirynell.com";
const headers = {
  "Access-Control-Allow-Origin": ORIGIN,
  "Access-Control-Allow-Headers": "apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Vary": "Origin",
};
const uuid = (x: unknown): x is string =>
  typeof x === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(x);

Deno.serve(async (req) => {
  if (req.headers.get("Origin") !== ORIGIN) return new Response(null, { status: 403, headers });
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return new Response(null, { status: 405, headers });

  try {
    const raw = await req.text();
    if (raw.length > 1500) return new Response(null, { status: 413, headers });
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return new Response(null, { status: 400, headers });
    const { event, eventId, sessionId, source, mode, songId, playId, seconds } = value;
    const validMode = mode === "next_up" || mode === "instagram";
    const validSource = ["instagram_referrer", "instagram_tag", "dashboard_qr", "unattributed"].includes(source);
    const bad = () => new Response(null, { status: 400, headers });
    if (!uuid(sessionId) || !validSource || (mode != null && !validMode)) return bad();

    let kind = event;
    let key = "visit";
    let song: string | null = null;
    let time = 0;
    switch (event) {
      case "visit":
        break;
      case "impression":
        if (!validMode) return bad();
        key = "impression:" + mode;
        break;
      case "selection":
        if (!validMode || !uuid(songId) || !uuid(eventId)) return bad();
        key = "selection:" + eventId;
        song = songId;
        break;
      case "start":
      case "duration":
        if (!uuid(songId) || !uuid(playId)) return bad();
        kind = "start";
        key = "play:" + playId;
        song = songId;
        if (event === "duration") {
          if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0 || seconds > 86400) return bad();
          time = Math.floor(seconds);
        }
        break;
      default:
        return bad();
    }

    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });
    const { error } = await sb.rpc("record_homepage_analytics", {
      p_session: sessionId, p_source: source, p_kind: kind, p_event_key: key,
      p_mode: validMode ? mode : null, p_song: song, p_seconds: time,
    });
    if (error) { console.error("Homepage analytics write failed", error.code); return new Response(null, { status: 503, headers }); }
    return new Response(null, { status: 204, headers });
  } catch {
    return new Response(null, { status: 400, headers });
  }
});
