// Team dashboard: top 3, points split, highlights and match trend. Port of backend/app/routers/dashboard.py.
import { z } from "zod";

import type { Match } from "../core";
import { Db, marks, parseJson } from "../db";
import { check, cmpLower, fail, pathId, qBool, type Router } from "../http";
import { currentUser, requireMember } from "../security";

const CATS = ["batting", "bowling", "fielding", "other"];
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Input should be a valid date").refine((s) => !Number.isNaN(Date.parse(s)), "Input should be a valid date");

const matchDate = (m: Match) => m.played_at || m.created_at.slice(0, 10);
const round2 = (n: number) => Math.round(n * 100) / 100;

function resolvePeriod(month: string | null, from: string | null, to: string | null): [string | null, string | null] {
  if (month) {
    const m = /^\s*(\d{1,4})-(\d{1,2})\s*$/.exec(month);
    const y = m ? Number(m[1]) : 0;
    const mo = m ? Number(m[2]) : 0;
    if (!m || y < 1 || mo < 1 || mo > 12) fail(422, "month must look like 2026-12");
    const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    const p = (n: number, w: number) => String(n).padStart(w, "0");
    return [`${p(y, 4)}-${p(mo, 2)}-01`, `${p(y, 4)}-${p(mo, 2)}-${p(last, 2)}`];
  }
  if (from && to && from > to) fail(422, "from_date is after to_date");
  return [from, to];
}

type Ranked = { display_name: string; points: number; rank?: number };
/** Competition ranking: 1, 1, 3. */
export function ranked<T extends Ranked>(rows: T[]): T[] {
  rows.sort((a, b) => b.points - a.points || cmpLower(a.display_name, b.display_name));
  rows.forEach((r, i) => (r.rank = i && rows[i - 1].points === r.points ? rows[i - 1].rank : i + 1));
  return rows;
}

function leader(values: Map<string, number>, names: Map<string, string>, label: string) {
  const vals = [...values].filter(([, v]) => v > 0);
  if (!vals.length) return null;
  const top = Math.max(...vals.map(([, v]) => v));
  const ids = vals.filter(([, v]) => v === top).map(([k]) => k).sort((a, b) => cmpLower(names.get(a)!, names.get(b)!));
  return { label, value: top, players: ids.map((i) => ({ player_id: i, display_name: names.get(i) })) };
}

/** max() that keeps the first of equal values, like Python's. */
function maxBy<T>(xs: Iterable<T>, key: (x: T) => number): T | null {
  let best: T | null = null;
  for (const x of xs) if (best === null || key(x) > key(best)) best = x;
  return best;
}

type L = { match_id: string; player_id: string; rule_id: string; label: string; units: number; points: number; category: string };
type P = { points: number; bonus: number; penalties: number; matches: Set<string>; by_category: Record<string, number>; per_match: Map<string, number> };

export function dashboardRoutes(r: Router) {
  r.get("/teams/{team_id}/dashboard", async (c) => {
    const db = new Db(c.env.DB);
    const user = await currentUser(c, db);
    const tid = pathId(c, "team_id");
    await requireMember(db, tid, user);
    const q = c.query;
    const from = q.get("from_date") ? check(isoDate, q.get("from_date"), "query") : null;
    const to = q.get("to_date") ? check(isoDate, q.get("to_date"), "query") : null;
    const month = q.get("month");
    const season = q.get("season");
    const includeDrafts = qBool(q.get("include_drafts"));
    const [start, end] = resolvePeriod(month, from, to);

    const all = await db.all<Match>("SELECT * FROM matches WHERE team_id = ? ORDER BY rowid", tid);
    const counted = all.filter((m) => includeDrafts || m.status === "published");
    const months = [...new Set(counted.map((m) => matchDate(m).slice(0, 7)))].sort().reverse();
    const matches = counted
      .filter((m) => (!season || m.season === season) && (!start || matchDate(m) >= start) && (!end || matchDate(m) <= end))
      .sort((a, b) => (matchDate(a) < matchDate(b) ? -1 : matchDate(a) > matchDate(b) ? 1 : 0));
    const ids = matches.map((m) => m.id);
    const period = { from: start, to: end, month, season, include_drafts: includeDrafts };
    if (!ids.length) {
      return {
        period, months, summary: { matches: 0 }, top3: [], leaderboard: [],
        by_category: Object.fromEntries(CATS.map((k) => [k, 0])), by_rule: [], highlights: {}, matches: [],
      };
    }

    const ledger = await db.all<L>(`SELECT match_id, player_id, rule_id, label, units, points, category FROM points_ledger WHERE match_id IN (${marks(ids.length)}) ORDER BY id`, ...ids);
    const stats = await db.all<{ match_id: string; player_id: string; stats: string; overrides: string }>(
      `SELECT match_id, player_id, stats, overrides FROM player_match_stats WHERE match_id IN (${marks(ids.length)}) ORDER BY rowid`,
      ...ids,
    );
    const names = new Map((await db.all<{ id: string; display_name: string }>("SELECT id, display_name FROM players WHERE team_id = ?", tid)).map((p) => [p.id, p.display_name]));

    const PL = new Map<string, P>();
    const getP = (pid: string) => {
      let p = PL.get(pid);
      if (!p) PL.set(pid, (p = { points: 0, bonus: 0, penalties: 0, matches: new Set(), by_category: Object.fromEntries(CATS.map((k) => [k, 0])), per_match: new Map() }));
      return p;
    };
    const byCat: Record<string, number> = Object.fromEntries(CATS.map((k) => [k, 0]));
    const byRule = new Map<string, { rule_id: string; label: string; category: string; points: number; units: number; players: Set<string> }>();
    const perMatchTotal = new Map<string, number>();
    for (const l of ledger) {
      const p = getP(l.player_id);
      p.points += l.points;
      if (l.points >= 0) p.bonus += l.points;
      else p.penalties += l.points;
      p.by_category[l.category] = (p.by_category[l.category] ?? 0) + l.points;
      p.matches.add(l.match_id);
      p.per_match.set(l.match_id, (p.per_match.get(l.match_id) ?? 0) + l.points);
      byCat[l.category] = (byCat[l.category] ?? 0) + l.points;
      perMatchTotal.set(l.match_id, (perMatchTotal.get(l.match_id) ?? 0) + l.points);
      let br = byRule.get(l.rule_id);
      if (!br) byRule.set(l.rule_id, (br = { rule_id: l.rule_id, label: l.label, category: l.category, points: 0, units: 0, players: new Set() }));
      br.points += l.points;
      br.units += l.units;
      br.players.add(l.player_id);
    }
    for (const s of stats) getP(s.player_id).matches.add(s.match_id); // appeared but scored nothing still counts

    const mobj = new Map(matches.map((m) => [m.id, m]));
    const board = ranked(
      [...PL].map(([pid, p]) => {
        const best = maxBy(p.per_match, ([, v]) => v);
        const n = p.matches.size;
        return {
          player_id: pid, display_name: names.get(pid) ?? "?", points: p.points, matches: n,
          avg: n ? round2(p.points / n) : 0, bonus: p.bonus, penalties: p.penalties, by_category: p.by_category,
          best_match: best ? { match_id: best[0], opponent: mobj.get(best[0])!.opponent, date: matchDate(mobj.get(best[0])!), points: best[1] } : null,
          rank: 0,
        };
      }),
    );

    const tot = new Map<string, Map<string, number>>();
    const bump = (k: string, pid: string, v: number) => {
      const m = tot.get(k) ?? new Map<string, number>();
      m.set(pid, (m.get(pid) ?? 0) + v);
      tot.set(k, m);
    };
    for (const s of stats) {
      const e = { ...parseJson<Record<string, unknown>>(s.stats, {}), ...parseJson<Record<string, unknown>>(s.overrides, {}) };
      for (const k of ["runs", "wickets", "catches", "maidens", "sixes"]) bump(k, s.player_id, Number(e[k] ?? 0) || 0);
    }
    for (const l of ledger) {
      if (l.rule_id === "manual_dropped_catch") bump("dropped", l.player_id, l.units);
      else if (l.rule_id === "manual_misfield_boundary") bump("misfields", l.player_id, l.units);
      else if (l.rule_id === "manual_brilliant_catch") bump("brilliant", l.player_id, l.units);
      if (l.points < 0) bump("penalty_points", l.player_id, -l.points);
    }
    const highlights: Record<string, unknown> = {};
    for (const [k, label] of [
      ["runs", "Most runs"], ["wickets", "Most wickets"], ["catches", "Most catches"], ["maidens", "Most maidens"],
      ["sixes", "Most sixes"], ["brilliant", "Most brilliant catches"], ["dropped", "Most dropped catches"],
      ["misfields", "Most misfields"], ["penalty_points", "Most penalty points"],
    ]) {
      const h = leader(tot.get(k) ?? new Map(), names, label);
      if (h) highlights[k] = h;
    }
    const single = maxBy(
      [...PL].flatMap(([pid, p]) => [...p.per_match].map(([mid, v]) => [pid, mid, v] as const)),
      (x) => x[2],
    );
    if (single) {
      const [pid, mid, v] = single;
      highlights.best_single_match = { label: "Best single match", value: v, players: [{ player_id: pid, display_name: names.get(pid) }], match_id: mid, opponent: mobj.get(mid)!.opponent };
    }

    const matchRows = matches.map((m) => {
      const scores = [...PL].filter(([, p]) => p.per_match.has(m.id)).map(([pid, p]) => [pid, p.per_match.get(m.id)!] as const);
      const mvp = maxBy(scores, (x) => x[1]);
      return {
        match_id: m.id, date: matchDate(m), opponent: m.opponent, status: m.status, team_points: perMatchTotal.get(m.id) ?? 0,
        mvp: mvp ? { player_id: mvp[0], display_name: names.get(mvp[0]), points: mvp[1] } : null,
      };
    });

    const total = ledger.reduce((a, l) => a + l.points, 0);
    return {
      period,
      months,
      summary: {
        matches: matches.length, players: board.length, total_points: total,
        bonus_points: ledger.filter((l) => l.points > 0).reduce((a, l) => a + l.points, 0),
        penalty_points: ledger.filter((l) => l.points < 0).reduce((a, l) => a + l.points, 0),
        avg_team_points_per_match: round2(total / matches.length),
      },
      top3: board.filter((b) => b.rank <= 3),
      leaderboard: board,
      by_category: byCat,
      by_rule: [...byRule.values()].map((v) => ({ ...v, players: v.players.size })).sort((a, b) => Math.abs(b.points) - Math.abs(a.points)),
      highlights,
      matches: matchRows,
    };
  });
}
