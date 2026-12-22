// Port of backend/tests/test_engine.py: same inputs, same expected points.
import { describe, expect, it } from "vitest";

import rulesJson from "../../backend/scoring/rules_default.json";
import { RuleError, scorePlayer, validateRuleset, type Ruleset } from "../src/engine";

const RULES = rulesJson as unknown as Ruleset;
const clone = (): Ruleset => structuredClone(RULES);

function pts(raw: Record<string, unknown>, manual: { rule_id: string; count?: number }[] = [], rules = RULES) {
  const r = scorePlayer("p1", raw, manual, rules);
  return { total: r.total, rows: Object.fromEntries(r.rows.map((x) => [x.rule_id, x.points])) as Record<string, number> };
}

describe("engine", () => {
  it("default rules are valid", () => validateRuleset(RULES));

  it("batter slab: highest only", () => {
    expect(pts({ runs: 52, balls_faced: 45 }).rows).toEqual({ bat_slab_batter: 15 });
  });

  it("all-rounder slab when also bowled", () => {
    const { rows } = pts({ runs: 52, balls_faced: 45, balls_bowled: 12, runs_conceded: 15 });
    expect(rows.bat_slab_allrounder).toBe(10);
    expect(rows.bat_slab_batter).toBeUndefined();
  });

  it("strike rate needs 12 balls", () => {
    expect(pts({ runs: 20, balls_faced: 11 }).rows.bat_strike_rate).toBeUndefined();
    expect(pts({ runs: 20, balls_faced: 12 }).rows.bat_strike_rate).toBe(5);
  });

  it("wickets and bonus", () => {
    let { rows } = pts({ wickets: 3, balls_bowled: 24, runs_conceded: 30 });
    expect([rows.bowl_wicket, rows.bowl_wicket_bonus]).toEqual([15, 5]);
    ({ rows } = pts({ wickets: 5, balls_bowled: 24, runs_conceded: 30 }));
    expect(rows.bowl_wicket_bonus).toBe(10);
  });

  it.each([[27, 5], [28, 0], [32, 0], [33, -5]])("economy bands: %i conceded -> %i", (conceded, expected) => {
    const { rows } = pts({ balls_bowled: 24, runs_conceded: conceded });
    expect((rows.bowl_economy_good ?? 0) + (rows.bowl_economy_bad ?? 0)).toBe(expected);
  });

  it("economy has no minimum overs", () => {
    expect(pts({ balls_bowled: 6, runs_conceded: 4 }).rows.bowl_economy_good).toBe(5);
  });

  it.each([
    [6, 1, false], [6, 2, true], [12, 2, true], [18, 2, false], [18, 3, true], [15, 3, true], [24, 3, false], [24, 4, true],
  ])("extras threshold scales: %i balls, %i extras -> %s", (balls, extras, penalised) => {
    expect("bowl_extras" in pts({ balls_bowled: balls, runs_conceded: balls, wides: extras }).rows).toBe(penalised);
  });

  it("no bowling rules if did not bowl", () => {
    expect(Object.keys(pts({ runs: 5, balls_faced: 10 }).rows).some((k) => k.startsWith("bowl_"))).toBe(false);
  });

  it("brilliant catch replaces a normal catch", () => {
    const { total, rows } = pts({ catches: 2 }, [{ rule_id: "manual_brilliant_catch", count: 1 }]);
    expect([rows.field_catch, rows.manual_brilliant_catch, total]).toEqual([5, 10, 15]);
  });

  it("manual deductions", () => {
    expect(pts({}, [{ rule_id: "manual_dropped_catch", count: 2 }, { rule_id: "manual_misfield_boundary", count: 1 }]).total).toBe(-25);
  });

  it("admins can reweight and add rules", () => {
    const rules = clone();
    for (const r of rules.rules) if (r.id === "bowl_wicket") r.points = 8;
    rules.rules.push({ id: "six_bonus", label: "Six bonus", kind: "per_unit", metric: "sixes", points: 2 });
    validateRuleset(rules);
    const { rows } = pts({ wickets: 1, sixes: 3, balls_bowled: 24, runs_conceded: 30 }, [], rules);
    expect([rows.bowl_wicket, rows.six_bonus]).toEqual([8, 6]);
  });

  it("disabled rule is skipped", () => {
    const rules = clone();
    for (const r of rules.rules) if (r.id === "bowl_economy_bad") r.enabled = false;
    expect(pts({ balls_bowled: 24, runs_conceded: 40 }, [], rules).rows.bowl_economy_bad).toBeUndefined();
  });

  it.each([
    { id: "x", label: "x", kind: "threshold", metric: "__import__", op: ">", value: 1, points: 1 },
    { id: "x", label: "x", kind: "threshold", metric: "runs", op: "eval", value: 1, points: 1 },
    { id: "x", label: "x", kind: "magic", metric: "runs", points: 1 },
    { id: "x", label: "x", kind: "threshold", metric: "constructor", op: ">", value: 1, points: 1 },
    { id: "x", label: "x", kind: "manual", points: 1, category: "vibes" },
  ])("rejects unsafe custom rule %#", (bad) => {
    expect(() => validateRuleset({ rules: [bad] })).toThrow(RuleError);
  });

  it("accepts a custom manual rule with a known category", () => {
    validateRuleset({ rules: [{ id: "x", label: "x", kind: "manual", points: 1, category: "other" }] });
  });

  it("maiden over bonus", () => {
    expect(pts({ balls_bowled: 24, runs_conceded: 30, maidens: 2 }).rows.bowl_maiden).toBe(10);
    expect(pts({ balls_bowled: 24, runs_conceded: 30 }).rows.bowl_maiden).toBeUndefined();
  });

  it.each([
    [4, 2, {}],
    [5, 2, { bat_fours_bonus: 5 }],
    [4, 3, { bat_sixes_bonus: 5 }],
    [6, 4, { bat_fours_bonus: 5, bat_sixes_bonus: 5 }],
  ])("boundary bonuses: %i fours, %i sixes", (fours, sixes, expected) => {
    const { rows } = pts({ runs: 10, balls_faced: 10, fours, sixes });
    const got = Object.fromEntries(Object.entries(rows).filter(([k]) => k === "bat_fours_bonus" || k === "bat_sixes_bonus"));
    expect(got).toEqual(expected);
  });
});
