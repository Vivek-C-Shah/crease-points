// Domain services: rules, scoring, ingest, players, audit. Port of backend/app/services/core.py.
import defaultRulesJson from "../../backend/scoring/rules_default.json";
import { Db, newId, nowIso, parseJson, type Row } from "./db";
import { RuleError, scoreMatch, validateRuleset, type Ruleset } from "./engine";
import { HttpError } from "./http";
import { extract, norm, pickOurTeam, type ScorecardPayload } from "./scorecard";
import { newJoinCode, type Player, type Team, type User } from "./security";

export type Match = {
  id: string;
  team_id: string;
  cricheroes_match_id: string | null;
  source_url: string | null;
  opponent: string | null;
  played_at: string | null;
  season: string | null;
  status: string;
  ruleset_id: string | null;
  raw_scorecard: string | null;
  ingest_warnings: string;
  fetched_at: string | null;
  published_at: string | null;
  published_by: string | null;
  created_at: string;
};
export type RulesetRow = { id: string; team_id: string; version: number; rules: string; is_active: number; created_by: string; created_at: string };
type Pms = { match_id: string; player_id: string; stats: string; overrides: string; edited_by: string | null };

export const defaultRules = (): Ruleset => structuredClone(defaultRulesJson) as Ruleset;

// ---------- output shapes (same JSON as the FastAPI response models) ----------

export const teamOut = (t: Team) => ({
  id: t.id,
  name: t.name,
  cricheroes_team_name: t.cricheroes_team_name,
  cricheroes_team_id: t.cricheroes_team_id,
});
/** join_code is only shown to admins: it lets people sign in to the team. */
export const myTeamOut = (t: Team, p: Player) => ({
  ...teamOut(t),
  my_role: p.role,
  my_player_id: p.id,
  join_code: p.role === "admin" ? t.join_code : null,
});
export const playerOut = (p: Player) => ({
  id: p.id,
  display_name: p.display_name,
  cricheroes_player_id: p.cricheroes_player_id,
  aliases: parseJson<string[]>(p.aliases, []),
  role: p.role,
  user_id: p.user_id,
});
export const matchOut = (m: Match) => ({
  id: m.id,
  opponent: m.opponent,
  played_at: m.played_at,
  season: m.season,
  status: m.status,
  source_url: m.source_url,
  cricheroes_match_id: m.cricheroes_match_id,
  fetched_at: m.fetched_at,
  published_at: m.published_at,
  ingest_warnings: parseJson<string[]>(m.ingest_warnings, []),
});
export const rulesetOut = (r: RulesetRow) => ({
  id: r.id,
  version: r.version,
  rules: parseJson<Ruleset>(r.rules, { rules: [] }),
  is_active: !!r.is_active,
  created_at: r.created_at,
});
export const eventOut = (e: Row) => ({
  id: e.id,
  player_id: e.player_id,
  rule_id: e.rule_id,
  count: e.count,
  note: e.note,
  created_at: e.created_at,
});

// ---------- audit ----------

export function auditStmt(db: Db, teamId: string, actor: User | null, action: string, payload?: unknown) {
  return db.stmt(
    "INSERT INTO audit_log (team_id, actor, action, payload, at) VALUES (?, ?, ?, ?, ?)",
    teamId,
    actor?.id ?? null,
    action,
    payload ? JSON.stringify(payload) : null,
    nowIso(),
  );
}
export const audit = (db: Db, teamId: string, actor: User | null, action: string, payload?: unknown) =>
  auditStmt(db, teamId, actor, action, payload).run();

// ---------- rules ----------

export async function activeRuleset(db: Db, teamId: string): Promise<RulesetRow> {
  const rs = await db.first<RulesetRow>("SELECT * FROM rulesets WHERE team_id = ? AND is_active = 1", teamId);
  if (!rs) throw new HttpError(500, "Team has no active ruleset");
  return rs;
}

export async function saveRuleset(db: Db, teamId: string, rules: unknown, user: User): Promise<RulesetRow> {
  const copy = structuredClone(rules) as Ruleset;
  try {
    validateRuleset(copy);
  } catch (e) {
    if (e instanceof RuleError) throw new HttpError(422, `Invalid rules: ${e.message}`);
    throw e;
  }
  const last = (await db.first<{ v: number | null }>("SELECT MAX(version) AS v FROM rulesets WHERE team_id = ?", teamId))?.v ?? 0;
  copy.version = last + 1;
  const row: RulesetRow = {
    id: newId(),
    team_id: teamId,
    version: last + 1,
    rules: JSON.stringify(copy),
    is_active: 1,
    created_by: user.id,
    created_at: nowIso(),
  };
  await db.batch([
    db.stmt("UPDATE rulesets SET is_active = 0 WHERE team_id = ?", teamId),
    db.stmt(
      "INSERT INTO rulesets (id, team_id, version, rules, is_active, created_by, created_at) VALUES (?, ?, ?, ?, 1, ?, ?)",
      row.id, teamId, row.version, row.rules, user.id, row.created_at,
    ),
  ]);
  return row;
}

export function manualRuleIds(rules: Ruleset): Set<string> {
  return new Set(rules.rules.filter((r) => r.kind === "manual" && (r.enabled ?? true)).map((r) => r.id as string));
}

export function manualRules(rules: Ruleset) {
  return rules.rules
    .filter((r) => r.kind === "manual" && (r.enabled ?? true))
    .map((r) => ({ id: r.id, label: r.label, points: r.points }));
}

/** Rules a match is scored with: its own published version, or the team's active rules. */
export async function rulesForMatch(db: Db, m: Match): Promise<RulesetRow> {
  if (m.status === "published" && m.ruleset_id) {
    const rs = await db.first<RulesetRow>("SELECT * FROM rulesets WHERE id = ?", m.ruleset_id);
    if (rs) return rs;
  }
  return activeRuleset(db, m.team_id);
}

// ---------- teams ----------

export async function uniqueJoinCode(db: Db): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const code = newJoinCode();
    if (!(await db.first("SELECT 1 FROM teams WHERE join_code = ?", code))) return code;
  }
  throw new HttpError(500, "Could not make a team code, try again");
}

export async function createTeam(db: Db, user: User, name: string, chName: string | null, chId: string | null): Promise<[Team, Player]> {
  const team: Team = {
    id: newId(),
    name,
    cricheroes_team_name: chName,
    cricheroes_team_id: chId,
    join_code: await uniqueJoinCode(db),
    created_by: user.id,
    created_at: nowIso(),
  };
  const me: Player = {
    id: newId(),
    team_id: team.id,
    display_name: user.name || user.phone,
    cricheroes_player_id: null,
    aliases: "[]",
    user_id: user.id,
    role: "admin",
    joined_at: nowIso(),
  };
  await db.batch([
    db.stmt(
      "INSERT INTO teams (id, name, cricheroes_team_name, cricheroes_team_id, join_code, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      team.id, name, chName, chId, team.join_code, user.id, team.created_at,
    ),
    db.stmt(
      "INSERT INTO players (id, team_id, display_name, aliases, user_id, role, joined_at) VALUES (?, ?, ?, '[]', ?, 'admin', ?)",
      me.id, team.id, me.display_name, user.id, me.joined_at,
    ),
  ]);
  await saveRuleset(db, team.id, defaultRules(), user);
  await audit(db, team.id, user, "team.created", { name });
  return [team, me];
}

// ---------- scoring ----------

export async function rescore(db: Db, match: Match, useActive = false): Promise<void> {
  let rs: RulesetRow;
  const pre: D1PreparedStatement[] = [];
  if (match.status === "published" && match.ruleset_id && !useActive) {
    rs = (await db.first<RulesetRow>("SELECT * FROM rulesets WHERE id = ?", match.ruleset_id)) ?? (await activeRuleset(db, match.team_id));
  } else {
    rs = await activeRuleset(db, match.team_id);
    if (match.status === "published") {
      match.ruleset_id = rs.id;
      pre.push(db.stmt("UPDATE matches SET ruleset_id = ? WHERE id = ?", rs.id, match.id));
    }
  }
  const stats: Record<string, Record<string, unknown>> = {};
  for (const s of await db.all<Pms>("SELECT * FROM player_match_stats WHERE match_id = ? ORDER BY rowid", match.id)) {
    stats[s.player_id] = { ...parseJson(s.stats, {}), ...parseJson(s.overrides, {}) };
  }
  const events = (await db.all<{ player_id: string; rule_id: string; count: number }>(
    "SELECT player_id, rule_id, count FROM manual_events WHERE match_id = ? ORDER BY rowid",
    match.id,
  )).map((e) => ({ player_id: e.player_id, rule_id: e.rule_id, count: e.count }));
  for (const e of events) stats[e.player_id] ??= {}; // players with only manual events still get scored
  const results = scoreMatch(stats, events, parseJson<Ruleset>(rs.rules, { rules: [] }));
  const stmts = [...pre, db.stmt("DELETE FROM points_ledger WHERE match_id = ?", match.id)];
  for (const [pid, res] of Object.entries(results)) {
    for (const r of res.rows) {
      stmts.push(
        db.stmt(
          "INSERT INTO points_ledger (match_id, player_id, ruleset_id, rule_id, label, units, points, source, category) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
          match.id, pid, rs.id, r.rule_id, r.label, r.units, r.points, r.source, r.category,
        ),
      );
    }
  }
  await db.batch(stmts);
}

export async function rescoreDrafts(db: Db, teamId: string): Promise<number> {
  const ms = await db.all<Match>("SELECT * FROM matches WHERE team_id = ? AND status = 'draft'", teamId);
  for (const m of ms) await rescore(db, m);
  return ms.length;
}

// ---------- ingest ----------

export async function ingest(db: Db, match: Match, team: Team, payload: ScorecardPayload, ourTeam: string | null, user: User) {
  if (match.status === "published") throw new HttpError(409, "Match is published. Reopen it to refresh.");
  let ours: string;
  try {
    ours = pickOurTeam(payload, [ourTeam ?? "", team.cricheroes_team_name ?? "", team.name]);
  } catch (e) {
    throw new HttpError(422, (e as Error).message);
  }
  const ex = extract(payload, ours);

  // Match scorecard names to the squad in memory, then write everything in one batch.
  const squad = await db.all<Player>("SELECT * FROM players WHERE team_id = ? ORDER BY rowid", team.id);
  const stmts: D1PreparedStatement[] = [];
  const created: string[] = [];
  const findOrCreate = (name: string, ref: string | null): Player => {
    if (ref) {
      const byRef = squad.find((p) => p.cricheroes_player_id === ref);
      if (byRef) return byRef;
    }
    const key = norm(name);
    for (const p of squad) {
      if (norm(p.display_name) === key || parseJson<string[]>(p.aliases, []).map(norm).includes(key)) {
        if (ref && !p.cricheroes_player_id) {
          p.cricheroes_player_id = ref;
          stmts.push(db.stmt("UPDATE players SET cricheroes_player_id = ? WHERE id = ?", ref, p.id));
        }
        return p;
      }
    }
    const p: Player = { id: newId(), team_id: team.id, display_name: name, cricheroes_player_id: ref, aliases: "[]", user_id: null, role: "member", joined_at: null };
    squad.push(p);
    stmts.push(
      db.stmt("INSERT INTO players (id, team_id, display_name, cricheroes_player_id, aliases, role) VALUES (?, ?, ?, ?, '[]', 'member')", p.id, team.id, name, ref),
    );
    created.push(name);
    return p;
  };

  const existing = new Map(
    (await db.all<Pms>("SELECT * FROM player_match_stats WHERE match_id = ?", match.id)).map((r) => [r.player_id, r]),
  );
  const seen = new Map<string, string>(); // player_id -> stats json (last one wins, like the Python version)
  for (const ep of ex.players) {
    const p = findOrCreate(ep.name, ep.player_ref);
    seen.set(p.id, JSON.stringify(ep.stats));
  }
  for (const [pid, statsJson] of seen) {
    if (existing.has(pid)) stmts.push(db.stmt("UPDATE player_match_stats SET stats = ? WHERE match_id = ? AND player_id = ?", statsJson, match.id, pid));
    else stmts.push(db.stmt("INSERT INTO player_match_stats (match_id, player_id, stats, overrides) VALUES (?, ?, ?, '{}')", match.id, pid, statsJson));
  }
  // Players no longer on the scorecard lose auto stats (rows with admin overrides are kept).
  for (const [pid, row] of existing) {
    if (seen.has(pid)) continue;
    if (Object.keys(parseJson(row.overrides, {})).length) stmts.push(db.stmt("UPDATE player_match_stats SET stats = '{}' WHERE match_id = ? AND player_id = ?", match.id, pid));
    else stmts.push(db.stmt("DELETE FROM player_match_stats WHERE match_id = ? AND player_id = ?", match.id, pid));
  }
  match.raw_scorecard = JSON.stringify(payload);
  match.ingest_warnings = JSON.stringify(ex.warnings);
  match.fetched_at = nowIso();
  match.opponent = match.opponent || ex.opponent;
  if (payload.match_ref) match.cricheroes_match_id = payload.match_ref;
  if (payload.url) match.source_url = payload.url;
  stmts.push(
    db.stmt(
      "UPDATE matches SET raw_scorecard = ?, ingest_warnings = ?, fetched_at = ?, opponent = ?, cricheroes_match_id = ?, source_url = ? WHERE id = ?",
      match.raw_scorecard, match.ingest_warnings, match.fetched_at, match.opponent, match.cricheroes_match_id, match.source_url, match.id,
    ),
  );
  await db.batch(stmts);
  await rescore(db, match);
  await audit(db, team.id, user, "match.ingested", { match: match.id, players: ex.players.length, created, warnings: ex.warnings });
  return { our_team: ours, opponent: ex.opponent, players: ex.players.length, new_players: created, warnings: ex.warnings };
}

// ---------- players ----------

/** Move everything from src into dst, then delete src. All in one atomic batch. */
export async function mergePlayers(db: Db, src: Player, dst: Player, extra: D1PreparedStatement[] = []): Promise<Player> {
  if (src.team_id !== dst.team_id || src.id === dst.id) throw new HttpError(422, "Can only merge two different players of the same team");
  const srcRows = await db.all<Pms>("SELECT * FROM player_match_stats WHERE player_id = ?", src.id);
  if (srcRows.length) {
    const dstMatches = new Set(
      (await db.all<{ match_id: string }>("SELECT match_id FROM player_match_stats WHERE player_id = ?", dst.id)).map((r) => r.match_id),
    );
    if (srcRows.some((r) => dstMatches.has(r.match_id))) {
      throw new HttpError(409, "Both players have stats in the same match; fix that match first");
    }
  }
  const stmts: D1PreparedStatement[] = [];
  for (const r of srcRows) {
    stmts.push(
      db.stmt("INSERT INTO player_match_stats (match_id, player_id, stats, overrides, edited_by) VALUES (?, ?, ?, ?, ?)", r.match_id, dst.id, r.stats, r.overrides, r.edited_by),
      db.stmt("DELETE FROM player_match_stats WHERE match_id = ? AND player_id = ?", r.match_id, src.id),
    );
  }
  stmts.push(
    db.stmt("UPDATE manual_events SET player_id = ? WHERE player_id = ?", dst.id, src.id),
    db.stmt("UPDATE points_ledger SET player_id = ? WHERE player_id = ?", dst.id, src.id),
    db.stmt("UPDATE invites SET player_id = ? WHERE player_id = ?", dst.id, src.id),
  );
  const names = new Set([...parseJson<string[]>(dst.aliases, []), src.display_name, ...parseJson<string[]>(src.aliases, [])]);
  names.delete(dst.display_name);
  const out: Player = { ...dst, aliases: JSON.stringify([...names].sort()), cricheroes_player_id: dst.cricheroes_player_id || src.cricheroes_player_id };
  if (src.user_id && !dst.user_id) {
    out.user_id = src.user_id;
    out.joined_at = src.joined_at;
    out.role = src.role === "admin" || dst.role === "admin" ? "admin" : dst.role;
    // Free the (team_id, user_id) unique slot first.
    stmts.push(db.stmt("UPDATE players SET user_id = NULL WHERE id = ?", src.id));
  }
  stmts.push(
    db.stmt(
      "UPDATE players SET aliases = ?, cricheroes_player_id = ?, user_id = ?, joined_at = ?, role = ? WHERE id = ?",
      out.aliases, out.cricheroes_player_id, out.user_id, out.joined_at, out.role, dst.id,
    ),
    db.stmt("DELETE FROM players WHERE id = ?", src.id),
    ...extra,
  );
  await db.batch(stmts);
  return out;
}

export async function adminCount(db: Db, teamId: string): Promise<number> {
  return (
    (await db.first<{ n: number }>("SELECT COUNT(*) AS n FROM players WHERE team_id = ? AND role = 'admin' AND user_id IS NOT NULL", teamId))?.n ?? 0
  );
}
