// Helpers for the rules editor. The server is the judge of validity (422 with a reason);
// these lists only drive the pickers. Mirrors backend/scoring/engine.py.
import type { Rule } from "./schemas";

export const METRIC_LABELS: Record<string, string> = {
  runs: "Runs",
  balls_faced: "Balls faced",
  fours: "Fours",
  sixes: "Sixes",
  strike_rate: "Strike rate",
  did_bat: "Batted (0/1)",
  balls_bowled: "Balls bowled",
  overs_bowled: "Overs bowled",
  overs_bowled_ceil: "Overs bowled (rounded up)",
  runs_conceded: "Runs conceded",
  wickets: "Wickets",
  maidens: "Maidens",
  wides: "Wides",
  no_balls: "No-balls",
  extras_bowled: "Wides + no-balls",
  economy: "Economy",
  did_bowl: "Bowled (0/1)",
  catches: "Catches",
  stumpings: "Stumpings",
  run_outs: "Run outs",
  joint_run_outs: "Joint run outs",
  runouts_stumpings: "Run outs + stumpings",
};

/** Unit names for "points per ..." summaries. */
const SINGULAR: Record<string, string> = {
  runs: "run", fours: "four", sixes: "six", wickets: "wicket", maidens: "maiden", wides: "wide",
  no_balls: "no-ball", extras_bowled: "wide or no-ball", catches: "catch", stumpings: "stumping",
  run_outs: "run out", joint_run_outs: "joint run out", runouts_stumpings: "run out or stumping",
};

/** Countable stats that make sense for "points per unit". */
export const PER_UNIT_METRICS = [
  "runs", "fours", "sixes", "wickets", "maidens", "wides", "no_balls", "extras_bowled",
  "catches", "stumpings", "run_outs", "joint_run_outs", "runouts_stumpings",
];
export const ALL_METRICS = Object.keys(METRIC_LABELS);
export const OPS = [">=", ">", "<=", "<", "==", "!="] as const;
export const KINDS = [
  { kind: "manual", label: "Tagged by admin", help: "Like dropped catch. Shows on the field sheet." },
  { kind: "per_unit", label: "Points per stat", help: "e.g. +2 for every six." },
  { kind: "threshold", label: "Bonus or penalty", help: "e.g. -5 for a duck, +5 for economy under 6." },
  { kind: "slab", label: "Slabs", help: "e.g. 25 runs +5, 50 runs +10. Highest slab counts." },
] as const;
export const CATEGORIES = ["batting", "bowling", "fielding", "other"] as const;

const BATTING = new Set(["runs", "balls_faced", "fours", "sixes", "strike_rate", "did_bat"]);
const BOWLING = new Set(["balls_bowled", "runs_conceded", "wickets", "maidens", "wides", "no_balls", "economy",
  "did_bowl", "overs_bowled", "overs_bowled_ceil", "extras_bowled"]);
const FIELDING = new Set(["catches", "stumpings", "run_outs", "joint_run_outs", "runouts_stumpings"]);

/** Same inference as the backend: explicit category, else from the metric; manual -> fielding. */
export function categoryOf(r: Rule): string {
  if (r.category) return r.category;
  if (r.kind === "manual") return "fielding";
  if (BATTING.has(r.metric ?? "")) return "batting";
  if (BOWLING.has(r.metric ?? "")) return "bowling";
  if (FIELDING.has(r.metric ?? "")) return "fielding";
  return "other";
}

function num(n: number | undefined): string {
  if (n === undefined) return "?";
  return n > 0 ? `+${n}` : String(n);
}

function valueText(v: unknown): string {
  if (typeof v === "number") return String(v);
  if (v && typeof v === "object" && "from" in v) {
    const d = v as { from: string; times?: number; min?: number };
    const base = `${METRIC_LABELS[d.from] ?? d.from}${d.times && d.times !== 1 ? ` x ${d.times}` : ""}`;
    return d.min !== undefined ? `${base} (min ${d.min})` : base;
  }
  return String(v);
}

/** One-line summary for the rules list. */
export function describe(r: Rule): string {
  const m = r.metric ? METRIC_LABELS[r.metric] ?? r.metric : "";
  switch (r.kind) {
    case "manual":
      return `${num(r.points)} each time, tagged by admin${r.replaces ? " (replaces the normal catch points)" : ""}`;
    case "per_unit":
      return `${num(r.points)} per ${SINGULAR[r.metric ?? ""] ?? m.toLowerCase()}`;
    case "threshold":
      return `${num(r.points)} when ${m.toLowerCase()} ${r.op} ${valueText(r.value)}`;
    case "slab":
      return (r.slabs ?? []).map((s) => `${s.min}: ${num(s.points)}`).join(", ") + (r.mode === "cumulative" ? " (all reached)" : "");
  }
}

export function newRuleId(label: string, kind: string, taken: string[]): string {
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "rule";
  const base = kind === "manual" ? `manual_${slug}` : slug;
  let id = base;
  for (let i = 2; taken.includes(id); i++) id = `${base}_${i}`;
  return id;
}
