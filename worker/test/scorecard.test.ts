// Port of backend/tests/test_adapter.py and test_real_scorecard.py.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { extract, oversToBalls, parseDismissal, pickOurTeam, ScorecardPayload } from "../src/scorecard";

export const PAYLOAD = {
  source: "cricheroes", match_ref: "9001",
  innings: [
    { batting_team: "Spartans XI", bowling_team: "Rivals",
      batting: [
        { name: "Vivek Shah", player_ref: "p1", dismissal: "c X b Y", runs: 52, balls: 30, fours: 6, sixes: 2 },
        { name: "Rohit Sharma (c)", dismissal: "not out", runs: 10, balls: 8 },
      ],
      did_not_bat: ["Kunal Patel"] },
    { batting_team: "Rivals", bowling_team: "Spartans XI",
      batting: [
        { name: "A", dismissal: "c Sharma b Vivek Shah", runs: 5, balls: 6 },
        { name: "B", dismissal: "run out (K Patel/Vivek Shah)", runs: 1, balls: 2 },
        { name: "C", dismissal: "c Unknown Guy b Kunal Patel", runs: 0, balls: 1 },
        { name: "D", dismissal: "c & b Kunal Patel", runs: 3, balls: 3 },
      ],
      bowling: [
        { name: "Vivek Shah", player_ref: "p1", overs: "4", runs: 27, wickets: 1, wides: 3 },
        { name: "Kunal Patel", overs: "2.3", runs: 20, wickets: 2, wides: 2, no_balls: 1 },
      ] },
  ],
};

describe("scorecard adapter", () => {
  it.each([
    ["c Rohit Sharma b Vivek Shah", "caught", ["Rohit Sharma"]],
    ["c & b Vivek Shah", "caught_and_bowled", ["Vivek Shah"]],
    ["c and b Patel", "caught_and_bowled", ["Patel"]],
    ["c †Dhoni b Patel", "caught", ["Dhoni"]],
    ["c sub (Kunal) b Patel", "caught", ["Kunal"]],
    ["st Dhoni b Patel", "stumped", ["Dhoni"]],
    ["run out (Jadeja)", "run_out", ["Jadeja"]],
    ["run out (Jadeja/Dhoni)", "run_out", ["Jadeja", "Dhoni"]],
    ["run out Jadeja", "run_out", ["Jadeja"]],
    ["b Bumrah", "bowled", []],
    ["lbw b Bumrah", "lbw", []],
    ["not out", "not_out", []],
    ["", "not_out", []],
  ])("parses %j", (text, kind, fielders) => {
    expect(parseDismissal(text)).toEqual({ kind, fielders });
  });

  it("overs to balls", () => {
    expect([oversToBalls("3.2"), oversToBalls("4"), oversToBalls("0.5")]).toEqual([20, 24, 5]);
    expect(() => oversToBalls("2.7")).toThrow();
  });

  it("picks our team loosely", () => {
    const p = ScorecardPayload.parse(PAYLOAD);
    expect(pickOurTeam(p, ["spartans"])).toBe("Spartans XI");
    expect(() => pickOurTeam(p, ["Nobody"])).toThrow();
  });

  it("extracts our side only", () => {
    const ex = extract(ScorecardPayload.parse(PAYLOAD), "Spartans XI");
    const by = Object.fromEntries(ex.players.map((p) => [p.name, p.stats]));
    expect(new Set(Object.keys(by))).toEqual(new Set(["Vivek Shah", "Rohit Sharma", "Kunal Patel"]));
    const [v, r, k] = [by["Vivek Shah"], by["Rohit Sharma"], by["Kunal Patel"]];
    expect([v.runs, v.balls_bowled, v.wides, v.joint_run_outs]).toEqual([52, 24, 3, 1]);
    expect(r.catches).toBe(1);
    expect([k.catches, k.joint_run_outs, k.balls_bowled, k.batted]).toEqual([1, 1, 15, false]);
    expect(ex.opponent).toBe("Rivals");
    expect(ex.warnings.some((w) => w.includes("Unknown Guy"))).toBe(true);
  });

  it("reads the real CricHeroes fixture cleanly", () => {
    const dir = join(__dirname, "..", "..", "mobile", "fixtures");
    const file = readdirSync(dir).find((f) => f.startsWith("28608786-") && f.endsWith(".expected.json"))!;
    const p = ScorecardPayload.parse(JSON.parse(readFileSync(join(dir, file), "utf-8")));
    const ex = extract(p, "BAJRANG XI");
    expect(ex.warnings).toEqual([]);
    expect(ex.opponent).toBe("MCC XI");
    const s = Object.fromEntries(ex.players.map((e) => [e.name, e.stats]));
    expect([s["Hiren Patel"].runs, s["Hiren Patel"].balls_faced, s["Hiren Patel"].sixes]).toEqual([38, 18, 3]);
    expect([s["Vivek Shah"].wickets, s["Vivek Shah"].runs_conceded, s["Vivek Shah"].balls_bowled]).toEqual([3, 27, 24]);
    expect(s["Vivek Shah"].catches).toBe(1);
    expect(s["Chirag Kapadiya"].catches).toBe(4);
    expect(s["Karan Thakor .77"].catches).toBe(1);
    expect(p.innings.map((i) => i.batting.reduce((a, b) => a + b.runs, 0))).toEqual([129 - 23, 131 - 1]);
  });
});
