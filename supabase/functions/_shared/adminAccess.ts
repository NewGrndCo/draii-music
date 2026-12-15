export type AccessRole = "owner" | "demo";
export type AccessConfig = {
  owner_digest: string | null;
  demo_digest: string | null;
  owner_revision: number;
  demo_revision: number;
};

const enc = new TextEncoder();
const now = () => Math.floor(Date.now() / 1000);
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function digest(secret: string, input: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return encode(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(input))));
}

export function matches(a: string, b: string) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export const pinDigest = (secret: string, role: AccessRole, pin: string) => digest(secret, "artist-access:pin:" + role + ":" + pin);

export async function issueAccess(secret: string, role: AccessRole, revision: number) {
  const exp = now() + (role === "owner" ? 8 : 2) * 3600;
  const payload = encode(enc.encode(JSON.stringify({ role, revision, exp })));
  return { token: payload + "." + await digest(secret, "artist-access:session:" + payload), role, exp };
}

export async function verifyAccess(secret: string, token: string, cfg: AccessConfig): Promise<AccessRole | null> {
  if (token.length > 1024) return null;
  const [payload, sig, extra] = token.split(".");
  if (!payload || !sig || extra !== undefined) return null;
  try {
    const current = matches(sig, await digest(secret, "artist-access:session:" + payload));
    const legacy = !current && cfg.owner_revision === 0 && !cfg.owner_digest && matches(sig, await digest(secret, payload));
    if (!current && !legacy) return null;
    const claims = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    if (!Number.isSafeInteger(claims.exp) || claims.exp <= now()) return null;
    if (legacy) return claims.role === undefined && claims.revision === undefined ? "owner" : null;
    if (claims.role === "owner" && claims.revision === cfg.owner_revision) return "owner";
    if (claims.role === "demo" && cfg.demo_digest && claims.revision === cfg.demo_revision) return "demo";
    return null;
  } catch {
    return null;
  }
}
