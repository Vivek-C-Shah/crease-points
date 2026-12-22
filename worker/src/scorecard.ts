// Scorecard payload -> per-player stats for OUR team. Port of backend/app/adapters/scorecard.py.
// The phone extracts the CricHeroes scorecard (mobile/scorecard-extractor.js) and posts it here;
// the server never fetches CricHeroes itself.
import { z } from "zod";

const int = (d = 0) =>
  z.preprocess((v) => (v === undefined || v === null || v === "" ? d : typeof v === "string" ? Number(v) : v), z.number().int());
const ref = z.preprocess((v) => (typeof v === "number" ? String(v) : v), z.string().nullable().optional()).transform((v) => v ?? null);

export const BatRow = z.object({
  name: z.string(),
  player_ref: ref,
  dismissal: z.preprocess((v) => v ?? "", z.string()),
  runs: int(),
  balls: int(),
  fours: int(),
  sixes: int(),
});
export const BowlRow = z.object({
  name: z.string(),
  player_ref: ref,
  overs: z.preprocess((v) => (v === undefined || v === null ? "0" : String(v)), z.string()),
  maidens: int(),
  runs: int(),
  wickets: int(),
  wides: int(),
  no_balls: int(),
});
export const Innings = z.object({
  batting_team: z.string(),
  bowling_team: z.string(),
  batting: z.array(BatRow).default([]),
  bowling: z.array(BowlRow).default([]),
  did_not_bat: z.array(z.string()).default([]),
});
export const ScorecardPayload = z.object({
  source: z.string().default("manual"),
  match_ref: ref,
  url: z.string().nullable().optional().transform((v) => v ?? null),
  innings: z.array(Innings),
});
export type ScorecardPayload = z.infer<typeof ScorecardPayload>;

// ---------- helpers ----------

export function oversToBalls(overs: string): number {
  const s = String(overs).trim() || "0";
  const bad = () => new Error(`bad overs value '${overs}'`);
  if (s.includes(".")) {
    const [o, b] = [s.slice(0, s.indexOf(".")), s.slice(s.indexOf(".") + 1)];
    if (!/^\d*$/.test(o) || !/^\d*$/.test(b)) throw bad();
    const balls = Number(b || 0);
    if (balls > 5) throw bad();
    return Number(o || 0) * 6 + balls;
  }
  const f = Number(s);
  if (!Number.isFinite(f)) throw bad();
  return Math.trunc(f) * 6;
}

export function cleanName(n: string): string {
  let s = n.replace(/[†*]|\(c\)|\(wk\)|\(c & wk\)/gi, "");
  s = s.trim().replace(/^\s*sub\s*\(?|\)\s*$/gi, "");
  s = s.replace(/\s+/g, " ");
  return s.replace(/^[ ()]+|[ ()]+$/g, "");
}

export const norm = (n: string) => cleanName(n).toLowerCase();

export type Dismissal = { kind: string; fielders: string[] };

const SPLIT = /\s*(?:\/|,|&(?!\s*b\b)|\band\b(?!\s*b\b))\s*/i;

export function parseDismissal(text: string): Dismissal {
  const t = (text || "").trim().replace(/\s+/g, " ");
  const low = t.toLowerCase();
  if (!t || ["not out", "batting", "dnb", "did not bat", "retired hurt", "retired out", "absent"].includes(low)) {
    return { kind: "not_out", fielders: [] };
  }
  let m = /^c\s*(?:&|and)\s*b\s+(.+)$/i.exec(t);
  if (m) return { kind: "caught_and_bowled", fielders: [cleanName(m[1])] };
  m = /^c\s+(.+?)\s+b\s+.+$/i.exec(t);
  if (m) return { kind: "caught", fielders: [cleanName(m[1])] };
  m = /^st\s+(.+?)\s+b\s+.+$/i.exec(t);
  if (m) return { kind: "stumped", fielders: [cleanName(m[1])] };
  m = /^run\s*out\s*\(?(.*?)\)?$/i.exec(t);
  if (m) return { kind: "run_out", fielders: m[1].split(SPLIT).map(cleanName).filter(Boolean) };
  if (/^lbw\b/i.test(t)) return { kind: "lbw", fielders: [] };
  if (/^b\s+/i.test(t)) return { kind: "bowled", fielders: [] };
  return { kind: "other", fielders: [] };
}

// ---------- result ----------

export type PlayerStats = Record<string, number | boolean>;
export type ExtractedPlayer = { name: string; player_ref: string | null; stats: PlayerStats };
export type Extracted = { our_team: string; opponent: string; players: ExtractedPlayer[]; warnings: string[] };

const zero = (): PlayerStats => ({
  runs: 0, balls_faced: 0, fours: 0, sixes: 0, balls_bowled: 0, runs_conceded: 0,
  wickets: 0, maidens: 0, wides: 0, no_balls: 0, catches: 0, stumpings: 0,
  run_outs: 0, joint_run_outs: 0, batted: false,
});

function teamNames(p: ScorecardPayload): string[] {
  const names: string[] = [];
  for (const inn of p.innings) for (const n of [inn.batting_team, inn.bowling_team]) if (n && !names.includes(n)) names.push(n);
  return names;
}

export function pickOurTeam(p: ScorecardPayload, candidates: string[]): string {
  const teams = teamNames(p);
  const want = candidates.filter(Boolean).map((c) => c.trim().toLowerCase());
  for (const t of teams) if (want.includes(t.trim().toLowerCase())) return t;
  for (const t of teams) if (want.some((w) => w && (t.toLowerCase().includes(w) || w.includes(t.toLowerCase())))) return t;
  throw new Error(`Could not find our team in scorecard. Teams found: [${teams.map((t) => `'${t}'`).join(", ")}]`);
}

export function extract(p: ScorecardPayload, ourTeam: string): Extracted {
  const warnings: string[] = [];
  const opponent = teamNames(p).find((t) => t !== ourTeam) ?? "";
  const players = new Map<string, ExtractedPlayer>();
  const get = (name: string, ref: string | null = null) => {
    const key = norm(name);
    let pl = players.get(key);
    if (!pl) players.set(key, (pl = { name: cleanName(name), player_ref: ref, stats: zero() }));
    else if (ref && !pl.player_ref) pl.player_ref = ref;
    return pl;
  };
  const add = (s: PlayerStats, k: string, v: number) => (s[k] = (s[k] as number) + v);

  // Pass 1: our batting and bowling rows (full names live here).
  for (const inn of p.innings) {
    if (inn.batting_team === ourTeam) {
      for (const r of inn.batting) {
        const s = get(r.name, r.player_ref).stats;
        add(s, "runs", r.runs);
        add(s, "balls_faced", r.balls);
        add(s, "fours", r.fours);
        add(s, "sixes", r.sixes);
        s.batted = true;
      }
      for (const n of inn.did_not_bat) get(n);
    } else if (inn.bowling_team === ourTeam) {
      for (const r of inn.bowling) {
        const s = get(r.name, r.player_ref).stats;
        let balls = 0;
        try {
          balls = oversToBalls(r.overs);
        } catch (e) {
          warnings.push((e as Error).message);
        }
        add(s, "balls_bowled", balls);
        add(s, "runs_conceded", r.runs);
        add(s, "wickets", r.wickets);
        add(s, "maidens", r.maidens);
        add(s, "wides", r.wides);
        add(s, "no_balls", r.no_balls);
      }
    }
  }

  // Pass 2: fielding credits from opponent dismissals.
  for (const inn of p.innings) {
    if (inn.bowling_team !== ourTeam) continue;
    for (const r of inn.batting) {
      const d = parseDismissal(r.dismissal);
      if (["caught", "caught_and_bowled", "stumped"].includes(d.kind)) {
        const f = resolveName(d.fielders[0], players);
        if (!f) {
          warnings.push(`Catch/stumping by '${d.fielders[0]}' (${r.dismissal}): ${unmatchedReason(d.fielders[0], players)}. Add it by hand.`);
          continue;
        }
        add(f.stats, d.kind === "stumped" ? "stumpings" : "catches", 1);
      } else if (d.kind === "run_out") {
        if (!d.fielders.length) {
          warnings.push(`Run out of ${r.name} has no fielder named`);
          continue;
        }
        for (const n of d.fielders) {
          const f = resolveName(n, players);
          if (!f) {
            warnings.push(`Run out by '${n}': ${unmatchedReason(n, players)}. Add it by hand.`);
            continue;
          }
          add(f.stats, d.fielders.length > 1 ? "joint_run_outs" : "run_outs", 1);
        }
      }
    }
  }
  return { our_team: ourTeam, opponent, players: [...players.values()], warnings };
}

/** Scorecards often abbreviate fielders ('Sharma', 'V Shah'). Unique match only. */
function resolveName(short: string, players: Map<string, ExtractedPlayer>) {
  const c = nameCandidates(short, players);
  return c.length === 1 ? c[0] : null;
}

function unmatchedReason(short: string, players: Map<string, ExtractedPlayer>) {
  const c = nameCandidates(short, players);
  return c.length > 1 ? `could be ${c.map((p) => p.name).join(" or ")}` : "not in our squad on this scorecard";
}

function nameCandidates(short: string, players: Map<string, ExtractedPlayer>): ExtractedPlayer[] {
  const key = norm(short);
  const hit = players.get(key);
  if (hit) return [hit];
  const toks = key.split(/\s+/).filter(Boolean);
  if (!toks.length) return [];
  const out: ExtractedPlayer[] = [];
  for (const [k, p] of players) {
    const kt = k.split(/\s+/).filter(Boolean);
    const last = toks[toks.length - 1];
    if (kt.includes(last) && (toks.length === 1 || toks.slice(0, -1).some((t) => kt.some((x) => t[0] === x[0])))) out.push(p);
    else if (k.startsWith(key) || key.startsWith(k)) out.push(p);
  }
  return [...new Set(out)];
}
