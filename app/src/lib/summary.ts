// Builds the WhatsApp match summary from a match's points: bowlers, fielding, batters,
// the top performer and a few notes, with a short remark when something went well or badly.
// WhatsApp formatting: *bold*, _italic_.
import type { LedgerRow, MatchDetail, PlayerPoints } from "./schemas";

type Stats = Record<string, number>;

const n = (s: Stats, k: string) => (typeof s[k] === "number" ? s[k] : Number(s[k]) || 0);
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export function signed(p: number): string {
  const v = Math.round(p * 100) / 100;
  return `*${v > 0 ? "+" : ""}${v}*`;
}

/** 2026-12-13 -> 13/12/26 */
export function shortDate(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1].slice(2)}` : "";
}

function overs(balls: number): string {
  return balls % 6 ? `${Math.floor(balls / 6)}.${balls % 6}` : String(balls / 6);
}

/** Short words for one ledger line, e.g. "3 wkts", "eco", "SR". */
function itemLabel(r: LedgerRow, s?: Stats): string {
  const u = Math.round(r.units);
  switch (r.rule_id) {
    case "bat_slab_batter":
    case "bat_slab_allrounder":
      return "runs";
    case "bat_strike_rate":
      return "SR";
    case "bat_fours_bonus":
      return s ? plural(n(s, "fours"), "four") : "fours";
    case "bat_sixes_bonus":
      return s ? plural(n(s, "sixes"), "six", "sixes") : "sixes";
    case "bowl_wicket":
      return plural(u, "wkt");
    case "bowl_wicket_bonus":
      return "wicket bonus";
    case "bowl_economy_good":
    case "bowl_economy_bad":
      return "eco";
    case "bowl_extras":
      return "extras";
    case "bowl_maiden":
      return plural(u, "maiden");
    case "field_catch":
      return plural(u, "catch", "catches");
    case "field_runout_stumping":
      return plural(u, "run out / stumping", "run outs / stumpings");
    case "field_joint_runout":
      return plural(u, "joint run out");
    case "manual_dropped_catch":
      return u > 1 ? `${u} drops` : "drop";
    case "manual_misfield_boundary":
      return u > 1 ? `${u} misfields` : "misfield";
    case "manual_brilliant_catch":
      return u > 1 ? `${u} brilliant catches` : "brilliant catch";
    default:
      return u > 1 && r.source !== "auto" ? `${r.label} x${u}` : r.label;
  }
}

const items = (rows: LedgerRow[], s?: Stats) =>
  rows.filter((r) => r.points !== 0).map((r) => `${itemLabel(r, s)} ${signed(r.points)}`).join(" · ");
const sum = (rows: LedgerRow[]) => rows.reduce((t, r) => t + r.points, 0);
const units = (rows: LedgerRow[], id: string) => rows.filter((r) => r.rule_id === id).reduce((t, r) => t + r.units, 0);

export function bowlingRemark(s: Stats): string | null {
  const balls = n(s, "balls_bowled"), wk = n(s, "wickets");
  const eco = balls ? (n(s, "runs_conceded") * 6) / balls : 0;
  const extras = n(s, "wides") + n(s, "no_balls");
  if (wk >= 5) return "Five-wicket haul 🔥";
  if (wk >= 3) return "Wicket machine";
  if (balls >= 12 && eco >= 10) return "Full premium service 💸";
  if (balls >= 12 && eco <= 5) return "Tight spell";
  if (extras >= Math.max(5, Math.ceil(balls / 6) * 2)) return "Too many extras, control the line";
  if (balls >= 12 && eco < 7) return "Good control";
  return null;
}

export function battingRemark(s: Stats): string | null {
  const r = n(s, "runs"), b = n(s, "balls_faced");
  const sr = b ? (r * 100) / b : 0;
  if (r >= 100) return "Century 💯";
  if (r >= 50) return "Half century ⭐";
  if (r >= 15 && sr >= 200) return "Storm mode ⚡";
  if (r >= 30 && sr >= 150) return "Power play firing";
  if (r >= 20 && b >= 15 && sr < 100) return "Responsible, but needed another gear";
  if (r >= 30) return "Solid knock";
  if (r === 0 && b > 0) return "Duck 🦆";
  return null;
}

/** Remark for the good side of fielding (catches, run outs). */
export function fieldingPraise(s: Stats, rows: LedgerRow[]): string | null {
  if (n(s, "catches") >= 3) return "Safe hands 🧤";
  if (units(rows, "manual_brilliant_catch") > 0) return "Stunner of a catch";
  if (n(s, "run_outs") + n(s, "stumpings") + n(s, "joint_run_outs") >= 2) return "Sharp work in the field";
  return null;
}

/** Remark for the bad side of fielding (drops, misfields). */
export function fieldingBlame(rows: LedgerRow[]): string | null {
  const drops = units(rows, "manual_dropped_catch"), misfields = units(rows, "manual_misfield_boundary");
  if (drops >= 2) return "Butter fingers 🧈";
  if (drops === 1) return "One went down";
  if (misfields >= 2) return "Leaky in the field";
  return null;
}

type Line = { name: string; points: number; text: string };

function line(name: string, rows: LedgerRow[], detail: string, remark: string | null, s?: Stats): Line {
  const points = sum(rows);
  const head = [`*${name}*`, detail].filter(Boolean).join(" ");
  const tail = items(rows, s);
  return { name, points, text: `${head}${tail ? ` ${tail}` : ""}${remark ? `\n_${remark}_` : ""}` };
}

const byPoints = (a: Line, b: Line) => b.points - a.points || a.name.localeCompare(b.name);

export function buildMatchSummary(detail: MatchDetail): string {
  const { match, players } = detail;
  const out: string[] = [];
  const date = shortDate(match.played_at);
  out.push(`Match summary${date ? ` *${date}*` : ""}`);
  if (match.opponent) out.push(`vs *${match.opponent}*`);

  const of = (p: PlayerPoints, cat: string) => p.rows.filter((r) => r.category === cat);
  const st = (p: PlayerPoints) => p.stats as Stats;

  // Bowling: everyone who bowled, best first; costly spells listed apart.
  const bowlers = players
    .filter((p) => n(st(p), "balls_bowled") > 0)
    .map((p) => {
      const s = st(p);
      const fig = `${n(s, "wickets")}/${n(s, "runs_conceded")} (${overs(n(s, "balls_bowled"))})`;
      return line(p.display_name, of(p, "bowling"), fig, bowlingRemark(s));
    })
    .sort(byPoints);
  const goodBowl = bowlers.filter((l) => l.points >= 0);
  const badBowl = bowlers.filter((l) => l.points < 0);
  if (goodBowl.length) out.push("", "*Best bowlers* 🎯", ...goodBowl.map((l) => l.text));
  if (badBowl.length) out.push("", "*Costly spells* 💸", ...badBowl.map((l) => l.text));

  // Fielding: catches and run outs first, then drops and misfields.
  const goodField: Line[] = [];
  const badField: Line[] = [];
  for (const p of players) {
    const rows = of(p, "fielding");
    const plus = rows.filter((r) => r.points > 0);
    const minus = rows.filter((r) => r.points < 0);
    if (plus.length) goodField.push(line(p.display_name, plus, "", fieldingPraise(st(p), rows)));
    if (minus.length) badField.push(line(p.display_name, minus, "", fieldingBlame(rows)));
  }
  if (goodField.length) out.push("", "*Best catches* 🧤", ...goodField.sort(byPoints).map((l) => l.text));
  if (badField.length) out.push("", "*Catch droppers* 🛵", ...badField.sort((a, b) => a.points - b.points || a.name.localeCompare(b.name)).map((l) => l.text));

  // Batting: everyone who scored or lost batting points, best first.
  const batters = players
    .filter((p) => st(p).batted || n(st(p), "balls_faced") > 0)
    .map((p) => {
      const s = st(p);
      return line(p.display_name, of(p, "batting"), `${n(s, "runs")} (${n(s, "balls_faced")})`, battingRemark(s), s);
    })
    .filter((l) => l.points !== 0 || /Duck|Half|Century|Storm/.test(l.text))
    .sort(byPoints);
  if (batters.length) out.push("", "*Best batters* 🏏", ...batters.map((l) => l.text));

  // Anything outside batting / bowling / fielding (custom rules).
  const other = players.filter((p) => of(p, "other").some((r) => r.points)).map((p) => line(p.display_name, of(p, "other"), "", null));
  if (other.length) out.push("", "*Other*", ...other.sort(byPoints).map((l) => l.text));

  const top = [...players].sort((a, b) => b.total - a.total || a.display_name.localeCompare(b.display_name))[0];
  if (top && top.total > 0) out.push("", `*Player of the match* ⭐ ${top.display_name} ${signed(top.total)}`);

  const notes = teamNotes(players);
  if (notes.length) out.push("", ...notes.map((t) => `Note: ${t}`));
  return out.join("\n");
}

/** Team-level notes when something stands out, good or bad. */
export function teamNotes(players: PlayerPoints[]): string[] {
  const s = players.map((p) => p.stats as Stats);
  const extras = s.reduce((t, x) => t + n(x, "wides") + n(x, "no_balls"), 0);
  const balls = s.reduce((t, x) => t + n(x, "balls_bowled"), 0);
  const drops = players.reduce((t, p) => t + units(p.rows, "manual_dropped_catch"), 0);
  const catches = s.reduce((t, x) => t + n(x, "catches"), 0);
  const runs = s.reduce((t, x) => t + n(x, "runs"), 0);
  const faced = s.reduce((t, x) => t + n(x, "balls_faced"), 0);
  const notes: string[] = [];
  if (balls && extras >= 10) {
    notes.push(`we bowled ${plural(extras, "wide or no-ball", "wides and no-balls")}, about ${overs(extras)} extra overs. Bowling control needs work.`);
  } else if (balls >= 60 && extras <= 3) {
    notes.push(`only ${plural(extras, "extra")} in the whole innings. Great discipline with the ball.`);
  }
  if (drops >= 3) notes.push(`${drops} dropped catches. Fielding was poor, catching practice needed.`);
  else if (catches >= 5 && drops === 0) notes.push(`${catches} catches and none dropped. Sharp in the field.`);
  if (faced >= 30 && (runs * 100) / faced >= 150) notes.push(`team strike rate ${Math.round((runs * 100) / faced)}. The batting fired.`);
  return notes;
}
