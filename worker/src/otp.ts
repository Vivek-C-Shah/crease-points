// Phone OTP. Port of backend/app/services/otp.py.
import { Db, nowIso } from "./db";
import { cfg, type Env } from "./env";
import { HttpError } from "./http";
import { hashCode, randomOtp } from "./security";

type OtpRow = { id: number; phone: string; code_hash: string; expires_at: string; attempts: number; used: number; team_id: string | null };

async function sendSms(env: Env, phone: string, code: string): Promise<boolean> {
  const c = cfg(env);
  if (c.otpProvider === "msg91") {
    if (!env.MSG91_AUTH_KEY || !env.MSG91_TEMPLATE_ID) throw new HttpError(500, "SMS provider is not configured");
    const url = new URL("https://control.msg91.com/api/v5/otp");
    url.searchParams.set("template_id", env.MSG91_TEMPLATE_ID);
    url.searchParams.set("mobile", phone.replace(/^\+/, ""));
    url.searchParams.set("otp", code);
    const r = await fetch(url, { method: "POST", headers: { authkey: env.MSG91_AUTH_KEY } });
    if (!r.ok) throw new HttpError(502, "Could not send the SMS, try again");
    return true;
  }
  return false; // dev provider: nothing is sent, the code is echoed back when OTP_DEV_ECHO is on
}

/** Returns {sent, dev_code?} (dev_code only from the dev provider with echo on). teamId is remembered so a new user can join that team on sign-in. */
export async function startOtp(db: Db, env: Env, phone: string, teamId: string | null) {
  const c = cfg(env);
  // expires_at = sent_at + ttl, so "sent in the last hour" is "expires after now - 1h + ttl".
  const since = new Date(Date.now() - 3600_000 + c.otpTtlMinutes * 60_000).toISOString();
  const recent = (await db.first<{ n: number }>("SELECT COUNT(*) AS n FROM otp_codes WHERE phone = ? AND expires_at > ?", phone, since))?.n ?? 0;
  if (recent >= 5) throw new HttpError(429, "Too many codes requested, try again later");
  const code = randomOtp();
  const expires = new Date(Date.now() + c.otpTtlMinutes * 60_000).toISOString();
  await db.batch([
    db.stmt("UPDATE otp_codes SET used = 1 WHERE phone = ? AND used = 0", phone),
    db.stmt(
      "INSERT INTO otp_codes (phone, code_hash, expires_at, attempts, used, team_id) VALUES (?, ?, ?, 0, 0, ?)",
      phone, await hashCode(env, phone, code), expires, teamId,
    ),
  ]);
  const sent = await sendSms(env, phone, code);
  return !sent && c.otpDevEcho ? { sent: true, dev_code: code } : { sent: true };
}

/** Checks the code; returns the team id the code was requested for (may be null). */
export async function verifyOtp(db: Db, env: Env, phone: string, code: string): Promise<string | null> {
  const c = cfg(env);
  const row = await db.first<OtpRow>("SELECT * FROM otp_codes WHERE phone = ? AND used = 0 ORDER BY id DESC LIMIT 1", phone);
  if (!row || row.expires_at < nowIso()) throw new HttpError(400, "Code expired, request a new one");
  if (row.attempts >= c.otpMaxAttempts) throw new HttpError(429, "Too many attempts, request a new code");
  if ((await hashCode(env, phone, code)) !== row.code_hash) {
    await db.run("UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?", row.id);
    throw new HttpError(400, "Wrong code");
  }
  await db.run("UPDATE otp_codes SET used = 1 WHERE id = ?", row.id);
  return row.team_id;
}
