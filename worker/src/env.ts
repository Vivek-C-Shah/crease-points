export interface Env {
  DB: D1Database;
  /** HMAC secret for login tokens and OTP hashes. Set with `wrangler secret put JWT_SECRET`. */
  JWT_SECRET: string;
  JWT_TTL_HOURS?: string;
  /** "dev" returns the code to the app; "msg91" sends an SMS. */
  OTP_PROVIDER?: string;
  OTP_DEV_ECHO?: string;
  OTP_TTL_MINUTES?: string;
  OTP_MAX_ATTEMPTS?: string;
  MSG91_AUTH_KEY?: string;
  MSG91_TEMPLATE_ID?: string;
  /** "open": any phone can sign in. "team_code": a team code or invite is needed to sign in. */
  LOGIN_MODE?: string;
  /** Secret code that lets the first admin sign in before any team exists. */
  BOOTSTRAP_CODE?: string;
  /** Public base URL of this Worker, used for invite links. */
  PUBLIC_URL?: string;
  /** Where the Android app can be downloaded. */
  APK_URL?: string;
  /** Only for local contract tests: enables POST /dev/reset. Never set in production. */
  DEV_RESET?: string;
}

export function cfg(env: Env) {
  const bool = (v: string | undefined, d: boolean) => (v === undefined ? d : ["1", "true", "yes"].includes(v.toLowerCase()));
  return {
    jwtSecret: env.JWT_SECRET || "dev-only-change-me-to-a-long-random-secret",
    jwtTtlHours: Number(env.JWT_TTL_HOURS ?? 720),
    otpProvider: env.OTP_PROVIDER ?? "dev",
    otpDevEcho: bool(env.OTP_DEV_ECHO, true),
    otpTtlMinutes: Number(env.OTP_TTL_MINUTES ?? 10),
    otpMaxAttempts: Number(env.OTP_MAX_ATTEMPTS ?? 5),
    loginMode: env.LOGIN_MODE === "team_code" ? ("team_code" as const) : ("open" as const),
    bootstrapCode: (env.BOOTSTRAP_CODE ?? "").trim(),
    publicUrl: (env.PUBLIC_URL ?? "https://creasepoints.app").replace(/\/$/, ""),
    apkUrl: env.APK_URL ?? "",
  };
}
