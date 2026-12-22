/**
 * @jest-environment node
 */
// Drives a real backend through the app's own API client, so every Zod schema is checked
// against live responses. Skipped unless CONTRACT_API_URL is set:
//   OTP_PROVIDER=dev OTP_DEV_ECHO=true uvicorn app.main:app --port 8010   (in backend/)
//   CONTRACT_API_URL=http://localhost:8010 npx jest contract
import fs from "fs";
import http from "http";
import path from "path";

// The React Native Jest setup replaces fetch; this covers what lib/api.ts uses.
function nodeFetch(url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method: init.method || "GET", headers: init.headers }, (res) => {
      let data = "";
      res.setEncoding("utf8");
      res.on("data", (c) => (data += c));
      res.on("end", () => {
        const status = res.statusCode ?? 0;
        resolve({ ok: status >= 200 && status < 300, status, text: async () => data });
      });
    });
    req.on("error", reject);
    if (init.body) req.write(init.body);
    req.end();
  });
}

const BASE = process.env.CONTRACT_API_URL;
const run = BASE ? describe : describe.skip;

run("API contract", () => {
  let api: typeof import("@/lib/api").api;
  let setToken: typeof import("@/lib/api").setToken;
  let ApiError: typeof import("@/lib/api").ApiError;

  beforeAll(() => {
    process.env.EXPO_PUBLIC_API_URL = BASE;
    (globalThis as { fetch: unknown }).fetch = nodeFetch;
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- must load after the env var is set
      const mod = require("@/lib/api");
      ({ api, setToken, ApiError } = mod);
    });
  });

  // Unique phones per run so the test can repeat against the same database.
  const suffix = String(Date.now()).slice(-6);
  const adminPhone = `98${suffix}11`;
  const memberPhone = `97${suffix}22`;

  async function login(phone: string, name: string) {
    const start = await api.otpStart(phone);
    expect(start.dev_code).toBeTruthy();
    const tok = await api.otpVerify(start.phone, start.dev_code!, name);
    setToken(tok.access_token);
    return tok;
  }

  it("runs the whole admin and member flow", async () => {
    const payload = JSON.parse(
      fs.readFileSync(path.join(__dirname, "..", "..", "..", "mobile", "fixtures", "mock.expected.json"), "utf8"),
    );

    const admin = await login(adminPhone, "Vivek Shah");
    expect((await api.me()).name).toBe("Vivek Shah");
    const team = await api.createTeam({ name: "Spartans", cricheroes_team_name: "Spartans XI" });
    expect(team.my_role).toBe("admin");
    expect((await api.teams()).map((t) => t.id)).toContain(team.id);

    // Match + ingest
    const match = await api.createMatch(team.id, { played_at: "2026-12-20", season: "2026-27", source_url: payload.url });
    const ing = await api.ingest(match.id, payload, "Spartans XI");
    expect(ing.our_team).toBe("Spartans XI");
    let detail = await api.match(match.id);
    expect(detail.match.opponent).toBe("Rivals");
    const vivek = detail.players.find((p) => p.display_name === "Vivek Shah")!;
    expect(vivek.total).toBeGreaterThan(0);

    // Field sheet, override, capture (off)
    const sheet = await api.fieldSheet(match.id);
    const drop = sheet.rules.find((r) => r.id === "manual_dropped_catch")!;
    const saved = await api.saveFieldSheet(match.id, { [vivek.player_id]: { [drop.id]: 1 } });
    expect(saved.players.find((p) => p.player_id === vivek.player_id)!.counts[drop.id]).toBe(1);
    await api.overrideStats(match.id, vivek.player_id, { runs: 55 });
    detail = await api.match(match.id);
    expect(detail.players.find((p) => p.player_id === vivek.player_id)!.overrides).toEqual({ runs: 55 });
    await expect(api.capture(match.id, { html: "<html></html>" })).rejects.toBeInstanceOf(ApiError);

    // Publish, dashboard, history, rescore, reopen
    expect((await api.publish(match.id)).status).toBe("published");
    const dash = await api.dashboard(team.id, { month: "2026-12" });
    expect(dash.summary.matches).toBe(1);
    // 55* (override) all-rounder slab +10, SR +5, 6 fours +5, wicket +5, economy 8.1 -5, 4 extras in 4 overs -5, dropped -10 = 5
    const row = dash.leaderboard.find((r) => r.display_name === "Vivek Shah")!;
    expect(row.points).toBe(5);
    expect(row.by_category.fielding).toBe(-10);
    expect(dash.top3[0].rank).toBe(1);
    expect((await api.dashboard(team.id, { from_date: "2027-01-01", to_date: "2027-01-31" })).summary.matches).toBe(0);
    expect((await api.history(vivek.player_id)).matches).toHaveLength(1);
    expect((await api.rescore(match.id, true)).status).toBe("published");
    expect((await api.reopen(match.id)).status).toBe("draft");

    // Rules: add a custom manual rule, then a bad one is refused with a reason
    const rules = await api.rules(team.id);
    const withHit = { ...rules.rules, rules: [...rules.rules.rules, { id: "manual_direct_hit", label: "Direct hit", kind: "manual", points: 3 }] };
    expect((await api.saveRules(team.id, withHit)).version).toBe(rules.version + 1);
    const bad = { ...rules.rules, rules: [...rules.rules.rules, { id: "x", label: "X", kind: "per_unit", metric: "nope", points: 1 }] };
    await expect(api.saveRules(team.id, bad)).rejects.toMatchObject({ status: 422 });
    expect((await api.ruleVersions(team.id)).length).toBeGreaterThanOrEqual(2);
    expect((await api.resetRules(team.id)).version).toBe(rules.version + 2);

    // Invite a member, who claims nothing and sees read-only data
    const invite = await api.createInvite(team.id, { max_uses: 5 });
    expect(invite.whatsapp_url).toMatch(/^https:\/\/wa\.me\//);
    setToken(null);
    expect((await api.previewInvite(invite.token)).team_name).toBe("Spartans");
    await login(memberPhone, "Rohit");
    const joined = await api.acceptInvite(invite.token);
    expect(joined.my_role).toBe("member");
    await expect(api.createMatch(team.id, {})).rejects.toMatchObject({ status: 403 });
    const squad = await api.players(team.id);
    expect(squad.length).toBeGreaterThanOrEqual(3);

    // Back to admin: promote and demote the member, add a player, merge, clean up
    setToken(admin.access_token);
    const rohit = squad.find((p) => p.id === joined.my_player_id)!;
    expect((await api.updatePlayer(rohit.id, { role: "admin" })).role).toBe("admin");
    expect((await api.updatePlayer(rohit.id, { role: "member" })).role).toBe("member");
    const dup = await api.addPlayer(team.id, "V Shah");
    const merged = await api.mergePlayers(team.id, dup.id, vivek.player_id);
    expect(merged.aliases).toContain("V Shah");
    await api.revokeInvite(team.id, invite.token);
    expect((await api.previewInvite(invite.token)).valid).toBe(false);
    await api.deleteMatch(match.id);
    expect(await api.matches(team.id)).toHaveLength(0);
  }, 60000);
});
