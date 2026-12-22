import { Db } from "./db";
import { cfg, type Env } from "./env";
import { HttpError, type Ctx } from "./http";

export type User = { id: string; phone: string; name: string | null; created_at: string };
export type Team = {
  id: string;
  name: string;
  cricheroes_team_name: string | null;
  cricheroes_team_id: string | null;
  join_code: string | null;
  created_by: string;
  created_at: string;
};
export type Player = {
  id: string;
  team_id: string;
  display_name: string;
  cricheroes_player_id: string | null;
  aliases: string;
  user_id: string | null;
  role: string;
  joined_at: string | null;
};

const PHONE_RE = /^\+[1-9]\d{7,14}$/;

/** E.164. Bare 10-digit numbers are treated as Indian (+91). */
export function normalizePhone(raw: string): string {
  let p = (raw || "").replace(/[\s\-()]/g, "");
  if (/^\d{10}$/.test(p)) p = "+91" + p;
  else if (/^0\d{10}$/.test(p)) p = "+91" + p.slice(1);
  else if (/^91\d{10}$/.test(p)) p = "+" + p;
  if (!PHONE_RE.test(p)) throw new HttpError(422, "Invalid phone number");
  return p;
}

const enc = new TextEncoder();
const keyCache = new Map<string, Promise<CryptoKey>>();
function hmacKey(secret: string) {
  let k = keyCache.get(secret);
  if (!k) {
    k = crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    keyCache.set(secret, k);
  }
  return k;
}
async function hmac(secret: string, data: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(data)));
}
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
function b64url(b: Uint8Array | string): string {
  const bytes = typeof b === "string" ? enc.encode(b) : b;
  let s = "";
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(s: string): string {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return decodeURIComponent(escape(b));
}

export async function hashCode(env: Env, phone: string, code: string): Promise<string> {
  return hex(await hmac(cfg(env).jwtSecret, `${phone}:${code}`));
}

/** URL-safe random token, like Python's secrets.token_urlsafe(16). */
export function newToken(nbytes = 16): string {
  return b64url(crypto.getRandomValues(new Uint8Array(nbytes)));
}

/** Short team code without look-alike characters (no 0/O, 1/I/L). */
export function newJoinCode(len = 6): string {
  const A = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return [...crypto.getRandomValues(new Uint8Array(len))].map((x) => A[x % A.length]).join("");
}

export function randomOtp(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return String(n).padStart(6, "0");
}

export async function createAccessToken(env: Env, userId: string): Promise<string> {
  const c = cfg(env);
  const head = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify({ sub: userId, exp: Math.floor(Date.now() / 1000) + c.jwtTtlHours * 3600 }));
  const sig = b64url(await hmac(c.jwtSecret, `${head}.${body}`));
  return `${head}.${body}.${sig}`;
}

async function verifyToken(env: Env, token: string): Promise<string | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [head, body, sig] = parts;
  const want = b64url(await hmac(cfg(env).jwtSecret, `${head}.${body}`));
  if (want.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff) return null;
  try {
    const h = JSON.parse(fromB64url(head));
    const p = JSON.parse(fromB64url(body));
    if (h.alg !== "HS256" || typeof p.sub !== "string" || typeof p.exp !== "number") return null;
    if (p.exp * 1000 < Date.now()) return null;
    return p.sub;
  } catch {
    return null;
  }
}

export async function currentUser(c: Ctx, db: Db): Promise<User> {
  const h = c.req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(h);
  if (!m) throw new HttpError(401, "Not signed in");
  const id = await verifyToken(c.env, m[1].trim());
  const user = id ? await db.first<User>("SELECT * FROM users WHERE id = ?", id) : null;
  if (!user) throw new HttpError(401, "Invalid token");
  return user;
}

export async function membership(db: Db, teamId: string, user: User): Promise<Player> {
  const p = await db.first<Player>("SELECT * FROM players WHERE team_id = ? AND user_id = ?", teamId, user.id);
  if (!p) throw new HttpError(404, "Team not found");
  return p;
}

export async function requireMember(db: Db, teamId: string, user: User): Promise<[Team, Player]> {
  const team = await db.first<Team>("SELECT * FROM teams WHERE id = ?", teamId);
  if (!team) throw new HttpError(404, "Team not found");
  return [team, await membership(db, teamId, user)];
}

export async function requireAdmin(db: Db, teamId: string, user: User): Promise<[Team, Player]> {
  const [team, me] = await requireMember(db, teamId, user);
  if (me.role !== "admin") throw new HttpError(403, "Admins only");
  return [team, me];
}
