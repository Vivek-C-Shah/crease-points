// Configurable cricket player-points engine. TypeScript port of backend/scoring/engine.py.
//
// Admins edit rules as JSON (no code). The engine only understands a fixed set of metrics,
// operators and rule kinds, so custom rules are safe to run.
//   threshold  metric <op> value -> points once (value may be dynamic)
//   per_unit   metric x points (wickets, catches, ...)
//   slab       slabs on a metric, mode "highest" (only top slab) or "cumulative"
//   manual     admin-tagged events; optional "replaces" swaps units out of a per_unit rule

type Stats = Record<string, number>;
export type Rule = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type Ruleset = { rules: Rule[]; [k: string]: unknown };

const OPS: Record<string, (a: number, b: number) => boolean> = {
  ">": (a, b) => a > b,
  ">=": (a, b) => a >= b,
  "<": (a, b) => a < b,
  "<=": (a, b) => a <= b,
  "==": (a, b) => a === b,
  "!=": (a, b) => a !== b,
};
const KINDS = new Set(["threshold", "per_unit", "slab", "manual"]);
export const CATEGORIES = ["batting", "bowling", "fielding", "other"] as const;
const BAT = new Set(["runs", "balls_faced", "fours", "sixes", "strike_rate", "did_bat"]);
const BOWL = new Set([
  "balls_bowled", "runs_conceded", "wickets", "maidens", "wides", "no_balls", "economy",
  "did_bowl", "overs_bowled", "overs_bowled_ceil", "extras_bowled",
]);
const FIELD = new Set(["catches", "stumpings", "run_outs", "joint_run_outs", "runouts_stumpings"]);

/** Raw stats the scorecard adapter provides for each player in a match. */
export const RAW_FIELDS = [
  "runs", "balls_faced", "fours", "sixes",
  "balls_bowled", "runs_conceded", "wickets", "maidens", "wides", "no_balls",
  "catches", "stumpings", "run_outs", "joint_run_outs",
];
const DERIVED_FIELDS = [
  "strike_rate", "economy", "did_bowl", "did_bat", "overs_bowled",
  "overs_bowled_ceil", "extras_bowled", "runouts_stumpings",
];
const METRICS = new Set([...RAW_FIELDS, ...DERIVED_FIELDS]);

export class RuleError extends Error {}

/** Dashboard bucket. Explicit "category" wins; else inferred from metric. Manual rules default to fielding. */
export function categoryOf(rule: Rule): string {
  if (rule.category) return rule.category;
  if (rule.kind === "manual") return "fielding";
  const m = rule.metric;
  return BAT.has(m) ? "batting" : BOWL.has(m) ? "bowling" : FIELD.has(m) ? "fielding" : "other";
}

const num = (v: unknown): number => (typeof v === "number" ? v : typeof v === "boolean" ? Number(v) : Number(v) || 0);

export function derive(raw: Record<string, unknown>): Stats {
  const s: Stats = {};
  for (const k of RAW_FIELDS) s[k] = num(raw[k] ?? 0) || 0;
  const bf = s.balls_faced;
  const bb = s.balls_bowled;
  s.did_bat = ("batted" in raw ? Boolean(raw.batted) : bf > 0) ? 1 : 0;
  s.did_bowl = bb > 0 ? 1 : 0;
  s.strike_rate = bf ? (s.runs * 100) / bf : 0;
  s.economy = bb ? (s.runs_conceded * 6) / bb : 0;
  s.overs_bowled = bb / 6;
  s.overs_bowled_ceil = Math.ceil(bb / 6);
  s.extras_bowled = s.wides + s.no_balls;
  s.runouts_stumpings = s.run_outs + s.stumpings;
  return s;
}

/** Numbers pass through; objects are dynamic thresholds: {from, times, min} -> max(min, stats[from] * times). */
function resolveValue(value: unknown, stats: Stats): number {
  if (typeof value === "number") return value;
  const v = value as { from: string; times?: number; min?: number };
  const base = stats[v.from] * (v.times ?? 1);
  return Math.max(v.min ?? base, base);
}

const checkCond = (c: Rule, stats: Stats) => OPS[c.op](stats[c.metric], resolveValue(c.value, stats));
const isNum = (v: unknown) => typeof v === "number" || typeof v === "boolean";
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Call when an admin saves rules. Throws RuleError on bad input. */
export function validateRuleset(ruleset: unknown): void {
  if (!isObj(ruleset)) throw new RuleError("rules must be an object");
  const rules = (ruleset.rules ?? []) as unknown;
  if (!Array.isArray(rules)) throw new RuleError("rules.rules must be a list");
  const ids = new Set<string>();
  for (const r of rules) {
    if (!isObj(r)) throw new RuleError("each rule must be an object");
    const rid = r.id as string;
    if (!rid || ids.has(rid)) throw new RuleError(`missing or duplicate rule id: '${rid ?? "None"}'`);
    ids.add(rid);
    const kind = r.kind as string;
    if (r.category != null && !(CATEGORIES as readonly string[]).includes(r.category as string)) {
      throw new RuleError(`${rid}: category must be one of ${JSON.stringify([...CATEGORIES].sort())}`);
    }
    if (!KINDS.has(kind)) throw new RuleError(`${rid}: unknown kind '${kind}'`);
    if (!isNum(r.points ?? 0)) throw new RuleError(`${rid}: points must be a number`);
    for (const c of (r.when ?? []) as Rule[]) {
      if (!isObj(c) || !METRICS.has(c.metric as string) || !((c.op as string) in OPS)) throw new RuleError(`${rid}: bad condition ${JSON.stringify(c)}`);
    }
    if (kind === "manual") continue;
    if (!METRICS.has(r.metric as string)) throw new RuleError(`${rid}: unknown metric '${String(r.metric)}'`);
    if (kind === "threshold") {
      if (!((r.op as string) in OPS)) throw new RuleError(`${rid}: bad op`);
      if (isObj(r.value) && !METRICS.has(r.value.from as string)) throw new RuleError(`${rid}: bad dynamic value`);
    }
    if (kind === "slab") {
      if (!["highest", "cumulative"].includes((r.mode as string) ?? "highest")) {
        throw new RuleError(`${rid}: mode must be highest or cumulative`);
      }
      if (!Array.isArray(r.slabs) || !r.slabs.length) throw new RuleError(`${rid}: slabs required`);
    }
  }
  const byId = new Map((rules as Rule[]).map((r) => [r.id, r]));
  for (const r of rules as Rule[]) {
    const rep = r.replaces;
    if (rep && (!byId.has(rep) || byId.get(rep)!.kind !== "per_unit")) {
      throw new RuleError(`${r.id}: replaces must point at a per_unit rule`);
    }
  }
}

export type LedgerRow = {
  player_id: string;
  rule_id: string;
  label: string;
  units: number;
  points: number;
  source: "auto" | "manual";
  category: string;
};

export type ManualIn = { rule_id: string; count?: number };

export function scorePlayer(playerId: string, raw: Record<string, unknown>, manual: ManualIn[], ruleset: Ruleset) {
  const stats = derive(raw);
  const rules = ruleset.rules.filter((r) => r.enabled ?? true);
  const byId = new Map(rules.map((r) => [r.id as string, r]));
  const rows: LedgerRow[] = [];

  // Manual events first, so "replaces" can reduce auto units.
  const replaced = new Map<string, number>();
  for (const ev of manual) {
    const r = byId.get(ev.rule_id);
    if (!r || r.kind !== "manual") continue;
    const n = ev.count ?? 1;
    rows.push({ player_id: playerId, rule_id: r.id, label: r.label, units: n, points: n * r.points, source: "manual", category: categoryOf(r) });
    if (r.replaces) replaced.set(r.replaces, (replaced.get(r.replaces) ?? 0) + n);
  }

  for (const r of rules) {
    if (r.kind === "manual") continue;
    if (!((r.when ?? []) as Rule[]).every((c) => checkCond(c, stats))) continue;
    const v = stats[r.metric];
    const row = (units: number, points: number) =>
      rows.push({ player_id: playerId, rule_id: r.id, label: r.label, units, points, source: "auto", category: categoryOf(r) });
    if (r.kind === "threshold") {
      if (OPS[r.op](v, resolveValue(r.value, stats))) row(1, r.points);
    } else if (r.kind === "per_unit") {
      const units = Math.max(0, v - (replaced.get(r.id) ?? 0));
      if (units) row(units, units * r.points);
    } else if (r.kind === "slab") {
      const hit = [...(r.slabs as { min: number; points: number }[])].sort((a, b) => a.min - b.min).filter((s) => v >= s.min);
      if (!hit.length) continue;
      const pts = (r.mode ?? "highest") === "highest" ? hit[hit.length - 1].points : hit.reduce((a, s) => a + s.points, 0);
      row(1, pts);
    }
  }
  return { player_id: playerId, rows, total: rows.reduce((a, r) => a + r.points, 0) };
}

export function scoreMatch(
  statsByPlayer: Record<string, Record<string, unknown>>,
  events: (ManualIn & { player_id: string })[],
  ruleset: Ruleset,
) {
  validateRuleset(ruleset);
  const res: Record<string, ReturnType<typeof scorePlayer>> = {};
  for (const [pid, raw] of Object.entries(statsByPlayer)) {
    res[pid] = scorePlayer(pid, raw, events.filter((e) => e.player_id === pid), ruleset);
  }
  return res;
}
