// Matches, ingest, stat overrides, manual events, publish, field sheet. Port of backend/app/routers/matches.py.
import { z } from "zod";

import {
  activeRuleset, audit, auditStmt, eventOut, ingest, manualRuleIds, manualRules, matchOut, rescore,
  rulesForMatch, type Match,
} from "../core";
import { Db, newId, nowIso, parseJson } from "../db";
import { RAW_FIELDS, type Ruleset } from "../engine";
import { body, cmpLower, fail, pathId, qBool, uuid, type Ctx, type Router } from "../http";
import { ScorecardPayload } from "../scorecard";
import { currentUser, requireAdmin, requireMember, type Player } from "../security";

const OVERRIDABLE = new Set([...RAW_FIELDS, "batted"]);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Input should be a valid date").refine((s) => !Number.isNaN(Date.parse(s)), "Input should be a valid date");
const MatchCreate = z.object({
  opponent: z.string().nullish(),
  played_at: date.nullish(),
  season: z.string().nullish(),
  source_url: z.string().nullish(),
  cricheroes_match_id: z.string().nullish(),
});
const MatchUpdate = MatchCreate.omit({ cricheroes_match_id: true });
const IngestIn = z.object({ payload: ScorecardPayload, our_team: z.string().nullish() });
const StatsOverride = z.object({ overrides: z.record(z.string(), z.union([z.number(), z.boolean()])) });
const EventCreate = z.object({
  player_id: uuid,
  rule_id: z.string(),
  count: z.number().int().min(1).max(20).default(1),
  note: z.string().max(300).nullish(),
});
const FieldSheetIn = z.object({ counts: z.record(uuid, z.record(z.string(), z.number().int())) });

type Pms = { player_id: string; stats: string; overrides: string };
const effective = (s: Pms) => ({ ...parseJson<object>(s.stats, {}), ...parseJson<object>(s.overrides, {}) });

async function ctx(c: Ctx) {
  const db = new Db(c.env.DB);
  return { db, user: await currentUser(c, db) };
}

async function getMatch(db: Db, id: string): Promise<Match> {
  const m = await db.first<Match>("SELECT * FROM matches WHERE id = ?", id);
  if (!m) fail(404, "Match not found");
  return m!;
}

const draft = (m: Match) => m.status !== "draft" && fail(409, "Match is published. Reopen it first.");

async function teamPlayer(db: Db, m: Match, playerId: string): Promise<Player> {
  const p = await db.first<Player>("SELECT * FROM players WHERE id = ?", playerId);
  if (!p || p.team_id !== m.team_id) fail(404, "Player not found");
  return p!;
}

async function sheet(db: Db, m: Match) {
  const rs = await rulesForMatch(db, m);
  const rules = manualRules(parseJson<Ruleset>(rs.rules, { rules: [] }));
  const played = new Set((await db.all<{ player_id: string }>("SELECT player_id FROM player_match_stats WHERE match_id = ?", m.id)).map((r) => r.player_id));
  const counts = new Map<string, Map<string, number>>();
  for (const e of await db.all<{ player_id: string; rule_id: string; count: number }>("SELECT player_id, rule_id, count FROM manual_events WHERE match_id = ?", m.id)) {
    const pc = counts.get(e.player_id) ?? new Map<string, number>();
    pc.set(e.rule_id, (pc.get(e.rule_id) ?? 0) + e.count);
    counts.set(e.player_id, pc);
  }
  const squad = await db.all<Player>("SELECT * FROM players WHERE team_id = ? ORDER BY rowid", m.team_id);
  squad.sort((a, b) => Number(!played.has(a.id)) - Number(!played.has(b.id)) || cmpLower(a.display_name, b.display_name));
  return {
    match_id: m.id,
    status: m.status,
    rules,
    players: squad.map((p) => ({
      player_id: p.id,
      display_name: p.display_name,
      played: played.has(p.id),
      counts: Object.fromEntries(rules.map((r) => [r.id, counts.get(p.id)?.get(r.id) ?? 0])),
    })),
  };
}

export function matchRoutes(r: Router) {
  r.post("/teams/{team_id}/matches", async (c) => {
    const { db, user } = await ctx(c);
    const tid = pathId(c, "team_id");
    await requireAdmin(db, tid, user);
    const b = await body(c, MatchCreate);
    if (b.cricheroes_match_id && (await db.first("SELECT 1 FROM matches WHERE team_id = ? AND cricheroes_match_id = ?", tid, b.cricheroes_match_id))) {
      fail(409, "This CricHeroes match is already added");
    }
    const m: Match = {
      id: newId(), team_id: tid, cricheroes_match_id: b.cricheroes_match_id ?? null, source_url: b.source_url ?? null,
      opponent: b.opponent ?? null, played_at: b.played_at ?? null, season: b.season ?? null, status: "draft",
      ruleset_id: null, raw_scorecard: null, ingest_warnings: "[]", fetched_at: null, published_at: null,
      published_by: null, created_at: nowIso(),
    };
    await db.batch([
      db.stmt(
        "INSERT INTO matches (id, team_id, cricheroes_match_id, source_url, opponent, played_at, season, status, ingest_warnings, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', '[]', ?)",
        m.id, tid, m.cricheroes_match_id, m.source_url, m.opponent, m.played_at, m.season, m.created_at,
      ),
      auditStmt(db, tid, user, "match.created", b),
    ]);
    return matchOut(m);
  }, 201);

  r.get("/teams/{team_id}/matches", async (c) => {
    const { db, user } = await ctx(c);
    const tid = pathId(c, "team_id");
    await requireMember(db, tid, user);
    const season = c.query.get("season");
    const rows = await db.all<Match>(
      `SELECT * FROM matches WHERE team_id = ?${season ? " AND season = ?" : ""} ORDER BY played_at IS NULL, played_at DESC, created_at DESC`,
      ...(season ? [tid, season] : [tid]),
    );
    return rows.map(matchOut);
  });

  r.patch("/matches/{match_id}", async (c) => {
    const { db, user } = await ctx(c);
    const m = await getMatch(db, pathId(c, "match_id"));
    await requireAdmin(db, m.team_id, user);
    const b = await body(c, MatchUpdate);
    for (const k of ["opponent", "played_at", "season", "source_url"] as const) if (b[k] !== undefined) m[k] = b[k] ?? null;
    await db.run("UPDATE matches SET opponent = ?, played_at = ?, season = ?, source_url = ? WHERE id = ?", m.opponent, m.played_at, m.season, m.source_url, m.id);
    return matchOut(m);
  });

  r.delete("/matches/{match_id}", async (c) => {
    const { db, user } = await ctx(c);
    const m = await getMatch(db, pathId(c, "match_id"));
    await requireAdmin(db, m.team_id, user);
    draft(m);
    await db.batch([
      auditStmt(db, m.team_id, user, "match.deleted", { match: m.id, opponent: m.opponent }),
      db.stmt("DELETE FROM points_ledger WHERE match_id = ?", m.id),
      db.stmt("DELETE FROM manual_events WHERE match_id = ?", m.id),
      db.stmt("DELETE FROM player_match_stats WHERE match_id = ?", m.id),
      db.stmt("DELETE FROM matches WHERE id = ?", m.id),
    ]);
  }, 204);

  r.get("/matches/{match_id}", async (c) => {
    const { db, user } = await ctx(c);
    const m = await getMatch(db, pathId(c, "match_id"));
    await requireMember(db, m.team_id, user);
    const ledger = await db.all<{ player_id: string; rule_id: string; label: string; units: number; points: number; source: string; category: string }>(
      "SELECT player_id, rule_id, label, units, points, source, category FROM points_ledger WHERE match_id = ? ORDER BY id",
      m.id,
    );
    const rows = new Map<string, typeof ledger>();
    for (const l of ledger) rows.set(l.player_id, [...(rows.get(l.player_id) ?? []), l]);
    const pms = new Map((await db.all<Pms>("SELECT * FROM player_match_stats WHERE match_id = ?", m.id)).map((s) => [s.player_id, s]));
    const ids = new Set([...rows.keys(), ...pms.keys()]);
    const names = new Map(
      (await db.all<{ id: string; display_name: string }>("SELECT p.id, p.display_name FROM players p WHERE p.team_id = ?", m.team_id)).map((p) => [p.id, p.display_name]),
    );
    const players = [...ids]
      .filter((pid) => names.has(pid))
      .map((pid) => {
        const pr = rows.get(pid) ?? [];
        const s = pms.get(pid);
        return {
          player_id: pid,
          display_name: names.get(pid)!,
          total: pr.reduce((a, r) => a + r.points, 0),
          rows: pr.map(({ player_id: _, ...rest }) => rest), // eslint-disable-line @typescript-eslint/no-unused-vars
          stats: s ? effective(s) : {},
          overrides: s ? parseJson<object>(s.overrides, {}) : {},
        };
      })
      .sort((a, b) => b.total - a.total || cmpLower(a.display_name, b.display_name));
    const rs = await rulesForMatch(db, m);
    const events = await db.all("SELECT * FROM manual_events WHERE match_id = ? ORDER BY created_at, rowid", m.id);
    return { match: matchOut(m), players, events: events.map(eventOut), manual_rules: manualRules(parseJson<Ruleset>(rs.rules, { rules: [] })) };
  });

  r.post("/matches/{match_id}/ingest", async (c) => {
    const { db, user } = await ctx(c);
    const m = await getMatch(db, pathId(c, "match_id"));
    const [team] = await requireAdmin(db, m.team_id, user);
    const b = await body(c, IngestIn);
    return ingest(db, m, team, b.payload, b.our_team ?? null, user);
  });

  r.put("/matches/{match_id}/stats/{player_id}", async (c) => {
    const { db, user } = await ctx(c);
    const m = await getMatch(db, pathId(c, "match_id"));
    await requireAdmin(db, m.team_id, user);
    draft(m);
    const p = await teamPlayer(db, m, pathId(c, "player_id"));
    const b = await body(c, StatsOverride);
    const bad = Object.keys(b.overrides).filter((k) => !OVERRIDABLE.has(k)).sort();
    if (bad.length) fail(422, `Unknown stat fields: [${bad.map((k) => `'${k}'`).join(", ")}]`);
    const ov = JSON.stringify(b.overrides); // replaces previous overrides; send {} to clear
    const row = await db.first<Pms>("SELECT * FROM player_match_stats WHERE match_id = ? AND player_id = ?", m.id, p.id);
    if (row) await db.run("UPDATE player_match_stats SET overrides = ?, edited_by = ? WHERE match_id = ? AND player_id = ?", ov, user.id, m.id, p.id);
    else await db.run("INSERT INTO player_match_stats (match_id, player_id, stats, overrides, edited_by) VALUES (?, ?, '{}', ?, ?)", m.id, p.id, ov, user.id);
    await rescore(db, m);
    await audit(db, m.team_id, user, "stats.overridden", { match: m.id, player: p.id, ...b.overrides });
    return { player_id: p.id, stats: effective({ player_id: p.id, stats: row?.stats ?? "{}", overrides: ov }) };
  });

  r.post("/matches/{match_id}/events", async (c) => {
    const { db, user } = await ctx(c);
    const m = await getMatch(db, pathId(c, "match_id"));
    await requireAdmin(db, m.team_id, user);
    draft(m);
    const b = await body(c, EventCreate);
    await teamPlayer(db, m, b.player_id);
    const rs = await activeRuleset(db, m.team_id);
    if (!manualRuleIds(parseJson<Ruleset>(rs.rules, { rules: [] })).has(b.rule_id)) fail(422, `'${b.rule_id}' is not an enabled manual rule`);
    const e = { id: newId(), player_id: b.player_id, rule_id: b.rule_id, count: b.count, note: b.note ?? null, created_at: nowIso() };
    await db.run(
      "INSERT INTO manual_events (id, match_id, player_id, rule_id, count, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      e.id, m.id, e.player_id, e.rule_id, e.count, e.note, user.id, e.created_at,
    );
    await rescore(db, m);
    await audit(db, m.team_id, user, "event.added", { match: m.id, ...b });
    return eventOut(e);
  }, 201);

  r.delete("/matches/{match_id}/events/{event_id}", async (c) => {
    const { db, user } = await ctx(c);
    const m = await getMatch(db, pathId(c, "match_id"));
    await requireAdmin(db, m.team_id, user);
    draft(m);
    const eid = pathId(c, "event_id");
    const e = await db.first<{ rule_id: string }>("SELECT rule_id FROM manual_events WHERE id = ? AND match_id = ?", eid, m.id);
    if (!e) fail(404, "Event not found");
    await db.run("DELETE FROM manual_events WHERE id = ?", eid);
    await rescore(db, m);
    await audit(db, m.team_id, user, "event.deleted", { match: m.id, event: eid, rule: e!.rule_id });
  }, 204);

  r.post("/matches/{match_id}/publish", async (c) => {
    const { db, user } = await ctx(c);
    const m = await getMatch(db, pathId(c, "match_id"));
    await requireAdmin(db, m.team_id, user);
    draft(m);
    await rescore(db, m);
    m.status = "published";
    m.ruleset_id = (await activeRuleset(db, m.team_id)).id;
    m.published_at = nowIso();
    m.published_by = user.id;
    await db.batch([
      db.stmt("UPDATE matches SET status = 'published', ruleset_id = ?, published_at = ?, published_by = ? WHERE id = ?", m.ruleset_id, m.published_at, user.id, m.id),
      auditStmt(db, m.team_id, user, "match.published", { match: m.id }),
    ]);
    return matchOut(m);
  });

  r.post("/matches/{match_id}/reopen", async (c) => {
    const { db, user } = await ctx(c);
    const m = await getMatch(db, pathId(c, "match_id"));
    await requireAdmin(db, m.team_id, user);
    m.status = "draft";
    m.published_at = null;
    m.published_by = null;
    await db.run("UPDATE matches SET status = 'draft', published_at = NULL, published_by = NULL WHERE id = ?", m.id);
    await rescore(db, m); // drafts always use the active rules
    await audit(db, m.team_id, user, "match.reopened", { match: m.id });
    return matchOut(m);
  });

  r.post("/matches/{match_id}/rescore", async (c) => {
    const { db, user } = await ctx(c);
    const m = await getMatch(db, pathId(c, "match_id"));
    await requireAdmin(db, m.team_id, user);
    const useActive = qBool(c.query.get("use_active_rules"));
    await rescore(db, m, useActive);
    await audit(db, m.team_id, user, "match.rescored", { match: m.id, use_active: useActive });
    return matchOut(m);
  });

  r.get("/matches/{match_id}/field-sheet", async (c) => {
    const { db, user } = await ctx(c);
    const m = await getMatch(db, pathId(c, "match_id"));
    await requireMember(db, m.team_id, user);
    return sheet(db, m);
  });

  r.put("/matches/{match_id}/field-sheet", async (c) => {
    const { db, user } = await ctx(c);
    const m = await getMatch(db, pathId(c, "match_id"));
    await requireAdmin(db, m.team_id, user);
    draft(m);
    const b = await body(c, FieldSheetIn);
    const allowed = manualRuleIds(parseJson<Ruleset>((await activeRuleset(db, m.team_id)).rules, { rules: [] }));
    const squad = new Set((await db.all<{ id: string }>("SELECT id FROM players WHERE team_id = ?", m.team_id)).map((p) => p.id));
    for (const [pid, rules] of Object.entries(b.counts)) {
      if (!squad.has(pid)) fail(404, `Player ${pid} not in this team`);
      for (const [rid, n] of Object.entries(rules)) {
        if (!allowed.has(rid)) fail(422, `'${rid}' is not an enabled manual rule`);
        if (n < 0 || n > 20) fail(422, "Counts must be between 0 and 20");
      }
    }
    const stmts: D1PreparedStatement[] = [];
    for (const [pid, rules] of Object.entries(b.counts)) {
      for (const [rid, n] of Object.entries(rules)) {
        stmts.push(db.stmt("DELETE FROM manual_events WHERE match_id = ? AND player_id = ? AND rule_id = ?", m.id, pid, rid));
        if (n) {
          stmts.push(
            db.stmt("INSERT INTO manual_events (id, match_id, player_id, rule_id, count, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", newId(), m.id, pid, rid, n, user.id, nowIso()),
          );
        }
      }
    }
    await db.batch(stmts);
    await rescore(db, m);
    await audit(db, m.team_id, user, "field_sheet.saved", { match: m.id, counts: b.counts });
    return sheet(db, m);
  });

  // Saving raw CricHeroes pages is a local debugging aid only; it has no disk to write to on Workers.
  r.post("/matches/{match_id}/capture", async () => fail(404, "Capture is off (set CAPTURE_DIR on the server)"));
}

