import { z } from "zod";

import { Db, newId, nowIso } from "../db";
import { cfg } from "../env";
import { body, fail, type Router } from "../http";
import { startOtp, verifyOtp } from "../otp";
import { createAccessToken, currentUser, normalizePhone, type Team, type User } from "../security";

const OtpStart = z.object({
  phone: z.string(),
  team_code: z.string().max(40).nullish(),
  invite_token: z.string().max(80).nullish(),
});
const OtpVerify = z.object({
  phone: z.string(),
  code: z.string().min(4).max(8),
  name: z.string().max(80).nullish(),
});
const MeUpdate = z.object({ name: z.string().min(1).max(80) });

export const userOut = (u: User) => ({ id: u.id, phone: u.phone, name: u.name });

const NEED_CODE = "Enter the team code your admin shared, or open their invite link";

/**
 * LOGIN_MODE=team_code: with no SMS provider the OTP is shown on screen, so it proves nothing.
 * Every sign-in then needs a team code (of a team the user is in, for existing users), a live
 * invite link, or the bootstrap code. Returns the team a new member joins on sign-in, if any.
 */
async function gate(db: Db, env: Parameters<typeof cfg>[0], phone: string, teamCode?: string | null, inviteToken?: string | null) {
  const c = cfg(env);
  if (c.loginMode !== "team_code") return null;
  const user = await db.first<User>("SELECT * FROM users WHERE phone = ?", phone);
  const code = (teamCode ?? "").trim().toUpperCase();
  if (code) {
    if (c.bootstrapCode && code === c.bootstrapCode.toUpperCase()) return null;
    const team = await db.first<Team>("SELECT * FROM teams WHERE join_code = ?", code);
    if (!team) fail(403, "That team code is not right. Check it with your admin.");
    if (user) {
      const member = await db.first("SELECT 1 FROM players WHERE team_id = ? AND user_id = ?", team!.id, user.id);
      // Existing users who are not in this team yet join it, same as a new user.
      return member ? null : team!.id;
    }
    return team!.id;
  }
  if (inviteToken) {
    const inv = await db.first<{ phone: string | null; expires_at: string; uses: number; max_uses: number; revoked: number }>(
      "SELECT phone, expires_at, uses, max_uses, revoked FROM invites WHERE token = ?",
      inviteToken,
    );
    if (!inv || inv.revoked || inv.expires_at < nowIso() || inv.uses >= inv.max_uses) fail(403, "This invite is expired or used up. Ask your admin for a new link.");
    if (inv!.phone && inv!.phone !== phone) fail(403, "This invite is for a different phone number");
    return null; // the app accepts the invite right after sign-in
  }
  return fail(403, NEED_CODE);
}

export function authRoutes(r: Router) {
  r.post("/auth/otp/start", async (c) => {
    const b = await body(c, OtpStart);
    const db = new Db(c.env.DB);
    const phone = normalizePhone(b.phone);
    const teamId = await gate(db, c.env, phone, b.team_code, b.invite_token);
    return { phone, ...(await startOtp(db, c.env, phone, teamId)) };
  });

  r.post("/auth/otp/verify", async (c) => {
    const b = await body(c, OtpVerify);
    const db = new Db(c.env.DB);
    const phone = normalizePhone(b.phone);
    const teamId = await verifyOtp(db, c.env, phone, b.code);
    let user = await db.first<User>("SELECT * FROM users WHERE phone = ?", phone);
    if (!user) {
      user = { id: newId(), phone, name: b.name ?? null, created_at: nowIso() };
      await db.run("INSERT INTO users (id, phone, name, created_at) VALUES (?, ?, ?, ?)", user.id, phone, user.name, user.created_at);
    } else if (b.name && !user.name) {
      user.name = b.name;
      await db.run("UPDATE users SET name = ? WHERE id = ?", b.name, user.id);
    }
    if (teamId && !(await db.first("SELECT 1 FROM players WHERE team_id = ? AND user_id = ?", teamId, user.id))) {
      await db.run(
        "INSERT INTO players (id, team_id, display_name, aliases, user_id, role, joined_at) VALUES (?, ?, ?, '[]', ?, 'member', ?)",
        newId(), teamId, user.name || user.phone, user.id, nowIso(),
      );
      await db.run(
        "INSERT INTO audit_log (team_id, actor, action, payload, at) VALUES (?, ?, 'team.joined_by_code', NULL, ?)",
        teamId, user.id, nowIso(),
      );
    }
    return { access_token: await createAccessToken(c.env, user.id), token_type: "bearer", user: userOut(user) };
  });

  r.get("/auth/me", async (c) => userOut(await currentUser(c, new Db(c.env.DB))));

  r.patch("/auth/me", async (c) => {
    const db = new Db(c.env.DB);
    const user = await currentUser(c, db);
    const b = await body(c, MeUpdate);
    await db.run("UPDATE users SET name = ? WHERE id = ?", b.name, user.id);
    return userOut({ ...user, name: b.name });
  });

  /** Tells the app whether to ask for a team code on the sign-in screen. */
  r.get("/auth/config", async (c) => {
    const k = cfg(c.env);
    return { login_mode: k.loginMode, sms: k.otpProvider !== "dev", apk_url: k.apkUrl || null };
  });
}
