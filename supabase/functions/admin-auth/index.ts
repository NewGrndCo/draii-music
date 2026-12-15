import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { digest, issueAccess, matches, pinDigest, verifyAccess } from "../_shared/adminAccess.ts";
import type { AccessConfig } from "../_shared/adminAccess.ts";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
};
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers });
const validPin = (s: unknown): s is string => typeof s === "string" && /^[0-9]{8,12}$/.test(s);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return json({ error: "Invalid request" }, 405);
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const url = Deno.env.get("SUPABASE_URL");
  const fallback = Deno.env.get("ADMIN_PASSWORD") || "";
  if (!secret || !url) return json({ error: "Access service unavailable" }, 503);
  try {
    const body = await req.json();
    const action = body?.action ?? "login";
    const sb = createClient(url, secret, { auth: { persistSession: false } });

    const shouldLimit = async (scope: "login" | "change") => {
      const ip = (req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",").at(-1) || "unknown").trim().slice(0, 80);
      const ipKey = await digest(secret, "artist-access:limit:" + scope + ":" + ip);
      const local = await sb.rpc("admin_access_take_attempt", { p_key: ipKey, p_limit: scope === "login" ? 10 : 8 });
      if (local.error) return json({ error: "Access service unavailable" }, 503);
      if (!local.data) return json({ error: "Too many attempts. Try again in 15 minutes." }, 429);
      if (scope === "login") {
        const global = await sb.rpc("admin_access_take_attempt", { p_key: "global", p_limit: 400 });
        if (global.error) return json({ error: "Access service unavailable" }, 503);
        if (!global.data) return json({ error: "Too many attempts. Try again in 15 minutes." }, 429);
        if (crypto.getRandomValues(new Uint8Array(1))[0] % 32 === 0) {
          await sb.from("admin_access_attempts").delete().lt("window_start", new Date(Date.now() - 3600000).toISOString());
        }
      }
      return null;
    };

    if (action === "login") {
      if (typeof body?.password !== "string" || !body.password || body.password.length > 256) {
        return json({ error: "Invalid code" }, 400);
      }
      const limit = await shouldLimit("login");
      if (limit) return limit;
    }

    const config = await sb.from("admin_access_config").select("owner_digest,demo_digest,owner_revision,demo_revision").eq("id", true).single();
    if (config.error || !config.data) return json({ error: "Access service unavailable" }, 503);
    const cfg = config.data as AccessConfig;
    const ownerMatches = async (pin: string) => cfg.owner_digest
      ? matches(cfg.owner_digest, await pinDigest(secret, "owner", pin))
      : !!fallback && matches(fallback, pin);
    const demoMatches = async (pin: string) => !!cfg.demo_digest && matches(cfg.demo_digest, await pinDigest(secret, "demo", pin));

    if (action === "login") {
      const owner = await ownerMatches(body.password);
      const demo = validPin(body.password) && await demoMatches(body.password);
      if (owner) return json(await issueAccess(secret, "owner", cfg.owner_revision));
      if (demo) return json(await issueAccess(secret, "demo", cfg.demo_revision));
      return json({ error: "Invalid code" }, 401);
    }

    const role = typeof body?.token === "string" ? await verifyAccess(secret, body.token, cfg) : null;
    if (action === "verify") return json({ valid: !!role, role });
    if (role !== "owner") return json({ error: "Unauthorized" }, 401);
    if (action === "status") return json({ demoEnabled: !!cfg.demo_digest });

    if (!["set-owner", "set-demo", "disable-demo"].includes(action)) return json({ error: "Invalid request" }, 400);
    const changeLimit = await shouldLimit("change");
    if (changeLimit) return changeLimit;
    const current = typeof body.currentPin === "string" ? body.currentPin : "";
    if (!current || current.length > 256 || !(await ownerMatches(current))) return json({ error: "Current owner PIN didn’t match." }, 400);
    let patch: Partial<AccessConfig>;
    if (action === "disable-demo") {
      patch = { demo_digest: null, demo_revision: cfg.demo_revision + 1 };
    } else {
      const pin = body.newPin;
      if (!validPin(pin)) return json({ error: "Use 8–12 digits for the new PIN." }, 400);
      if (await ownerMatches(pin) || await demoMatches(pin) || /^([0-9])\1+$/.test(pin) || "012345678901".includes(pin) || "987654321098".includes(pin)) {
        return json({ error: "Choose a different PIN that isn’t a simple sequence." }, 400);
      }
      patch = action === "set-owner"
        ? { owner_digest: await pinDigest(secret, "owner", pin), owner_revision: cfg.owner_revision + 1 }
        : { demo_digest: await pinDigest(secret, "demo", pin), demo_revision: cfg.demo_revision + 1 };
    }
    const updated = await sb.from("admin_access_config").update(patch).eq("id", true)
      .eq("owner_revision", cfg.owner_revision).eq("demo_revision", cfg.demo_revision).select("id").maybeSingle();
    if (updated.error) return json({ error: "Couldn’t save access settings." }, 503);
    if (!updated.data) return json({ error: "Access settings changed. Reload and try again." }, 409);
    if (action === "set-owner") return json(await issueAccess(secret, "owner", patch.owner_revision!));
    return json({ demoEnabled: action === "set-demo" });
  } catch {
    return json({ error: "Access request failed" }, 500);
  }
});
