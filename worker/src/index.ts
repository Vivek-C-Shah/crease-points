// CreasePoints API on Cloudflare Workers + D1.
import { cfg, type Env } from "./env";
import { HttpError, json, Router } from "./http";
import { authRoutes } from "./routes/auth";
import { dashboardRoutes } from "./routes/dashboard";
import { matchRoutes } from "./routes/matches";
import { teamRoutes } from "./routes/teams";

const DEV_SECRET = "dev-only-change-me-to-a-long-random-secret";
const TABLES = ["audit_log", "points_ledger", "manual_events", "player_match_stats", "matches", "rulesets", "invites", "players", "teams", "otp_codes", "users"];

const router = new Router();
router.get("/health", async () => ({ ok: true }));
authRoutes(router);
teamRoutes(router);
matchRoutes(router);
dashboardRoutes(router);

router.post("/dev/reset", async (c) => {
  if (c.env.DEV_RESET !== "true") throw new HttpError(404, "Not Found");
  await c.env.DB.batch(TABLES.map((t) => c.env.DB.prepare(`DELETE FROM ${t}`)));
  return { ok: true };
});

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** WhatsApp invite links land here: open the app, or download it first. */
router.get("/invite/{token}", async (c) => {
  const token = c.params.token;
  const apk = cfg(c.env).apkUrl;
  const deep = `creasepoints://invite/${encodeURIComponent(token)}`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Join your team on CreasePoints</title>
<style>body{margin:0;font-family:system-ui,sans-serif;background:#0b3d2e;color:#fff;display:grid;place-items:center;min-height:100vh}
main{max-width:380px;padding:28px;text-align:center}h1{font-size:28px;margin:0 0 8px}p{opacity:.85;line-height:1.5}
a.b{display:block;margin:14px 0;padding:14px 18px;border-radius:14px;font-weight:700;text-decoration:none}
.p{background:#f5b700;color:#1b1b1b}.s{background:rgba(255,255,255,.12);color:#fff}code{background:rgba(0,0,0,.3);padding:2px 6px;border-radius:6px}</style></head>
<body><main><h1>🏏 You're invited</h1><p>Tap below to open the invite in the CreasePoints app.</p>
<a class="b p" href="${esc(deep)}">Open in the app</a>
${apk ? `<a class="b s" href="${esc(apk)}">Don't have it? Download for Android</a>` : ""}
<p style="font-size:13px">If the app does not open, install it, then tap this link again from WhatsApp.</p></main></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
});

router.get("/download", async (c) => {
  const apk = cfg(c.env).apkUrl;
  if (!apk) throw new HttpError(404, "No download yet");
  return Response.redirect(apk, 302);
});

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "access-control-allow-headers": "authorization, content-type",
  "access-control-max-age": "86400",
};

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    let res: Response;
    try {
      const c = cfg(env);
      if (c.otpProvider !== "dev" && c.jwtSecret === DEV_SECRET) throw new HttpError(500, "Set JWT_SECRET before using a real SMS provider");
      if (!env.JWT_SECRET && env.DEV_RESET !== "true" && c.loginMode === "team_code") throw new HttpError(500, "Set JWT_SECRET with `wrangler secret put JWT_SECRET`");
      res = await router.handle(req, env);
    } catch (e) {
      if (e instanceof HttpError) res = json({ detail: e.detail }, e.status);
      else {
        console.error(e);
        res = json({ detail: "Internal Server Error" }, 500);
      }
    }
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
    return out;
  },
} satisfies ExportedHandler<Env>;
