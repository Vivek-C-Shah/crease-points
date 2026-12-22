import { monthBounds, prevMonth, rangeLabel } from "@/lib/format";
import { medal, rankBoard } from "@/lib/ranking";
import { MatchDetail, type BoardRow } from "@/lib/schemas";
import { battingRemark, bowlingRemark, buildMatchSummary, shortDate, signed, teamNotes } from "@/lib/summary";

// Real match (MCC XI vs Bajrang XI, 13 Dec 2026) scored by the backend, with field sheet drops
// added: Chirag 2, Deval 1, Vivek 1, and a misfield by Darshan.
const detail = MatchDetail.parse(require("./fixtures/match-28608786.json"));

describe("match summary", () => {
  const text = buildMatchSummary(detail);

  it("has the date, opponent and sections in order", () => {
    expect(text.startsWith("Match summary *13/12/26*\nvs *MCC XI*")).toBe(true);
    const order = ["*Best bowlers*", "*Costly spells*", "*Best catches*", "*Catch droppers*", "*Best batters*", "*Player of the match*"];
    const at = order.map((h) => text.indexOf(h));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("shows figures, points and remarks", () => {
    expect(text).toContain("*Vivek Shah* 3/27 (4) 3 wkts *+15* · wicket bonus *+5* · eco *+5* · extras *-5*\n_Wicket machine_");
    expect(text).toContain("*Soham Mistry* 0/44 (4) eco *-5*\n_Full premium service 💸_");
    expect(text).toContain("*Chirag Kapadiya* 4 catches *+20*\n_Safe hands 🧤_");
    expect(text).toContain("*Chirag Kapadiya* 2 drops *-20*\n_Butter fingers 🧈_");
    expect(text).toContain("*Hiren Patel* 38 (18) runs *+10* · SR *+5* · 3 sixes *+5*\n_Storm mode ⚡_");
    expect(text).toContain("*Player of the match* ⭐ Hiren Patel *+35*");
  });

  it("adds team notes for extras and drops", () => {
    expect(text).toContain("Note: we bowled 22 wides and no-balls");
    expect(text).toContain("Note: 4 dropped catches.");
  });

  it("is English only and has no empty sections", () => {
    expect(text).not.toMatch(/[\u0A80-\u0AFF]/); // no Gujarati script
    const lines = text.split("\n");
    lines.forEach((l, i) => {
      if (/^\*(Best|Costly|Catch)/.test(l)) expect(lines[i + 1]).toMatch(/^\*\S/);
    });
  });
});

describe("remarks", () => {
  it("bowling", () => {
    expect(bowlingRemark({ balls_bowled: 24, runs_conceded: 18, wickets: 5 })).toMatch(/Five-wicket/);
    expect(bowlingRemark({ balls_bowled: 24, runs_conceded: 44, wickets: 0 })).toMatch(/premium/);
    expect(bowlingRemark({ balls_bowled: 24, runs_conceded: 18, wickets: 1 })).toBe("Tight spell");
    expect(bowlingRemark({ balls_bowled: 12, runs_conceded: 15, wickets: 0, wides: 6 })).toMatch(/extras/);
    expect(bowlingRemark({ balls_bowled: 6, runs_conceded: 8, wickets: 0 })).toBeNull();
  });
  it("batting", () => {
    expect(battingRemark({ runs: 52, balls_faced: 40 })).toMatch(/Half century/);
    expect(battingRemark({ runs: 16, balls_faced: 5 })).toMatch(/Storm/);
    expect(battingRemark({ runs: 30, balls_faced: 31 })).toMatch(/another gear/);
    expect(battingRemark({ runs: 0, balls_faced: 3 })).toMatch(/Duck/);
    expect(battingRemark({ runs: 8, balls_faced: 9 })).toBeNull();
  });
  it("team notes praise discipline too", () => {
    const tidy = [{ player_id: "a", display_name: "A", total: 0, rows: [], overrides: {}, stats: { balls_bowled: 120, wides: 1, catches: 5 } }];
    expect(teamNotes(tidy)).toEqual([
      "only 1 extra in the whole innings. Great discipline with the ball.",
      "5 catches and none dropped. Sharp in the field.",
    ]);
  });
  it("formats points and dates", () => {
    expect(signed(5)).toBe("*+5*");
    expect(signed(-10)).toBe("*-10*");
    expect(signed(0)).toBe("*0*");
    expect(shortDate("2026-12-13")).toBe("13/12/26");
    expect(shortDate(null)).toBe("");
  });
});

describe("ranking", () => {
  const row = (name: string, points: number, cat: Record<string, number>, matches = 1): BoardRow => ({
    player_id: name, display_name: name, points, matches, avg: points / matches, bonus: 0, penalties: 0,
    by_category: cat, best_match: null, rank: 0,
  });
  const rows = [row("Vivek", 15, { bowling: 20, fielding: -5 }), row("Hiren", 30, { batting: 15, bowling: 15 }), row("Chirag", 0, { fielding: 0 }, 2), row("Bharat", 15, { bowling: 15 })];

  it("ranks by total with shared places", () => {
    expect(rankBoard(rows, "total").map((r) => [r.place, r.display_name])).toEqual([[1, "Hiren"], [2, "Bharat"], [2, "Vivek"], [4, "Chirag"]]);
  });
  it("ranks by one part of the game", () => {
    expect(rankBoard(rows, "bowling").map((r) => r.display_name).slice(0, 2)).toEqual(["Vivek", "Bharat"]);
    expect(rankBoard(rows, "fielding")[3]).toMatchObject({ display_name: "Vivek", score: -5 });
  });
  it("medals and months", () => {
    expect([1, 2, 3, 4].map(medal)).toEqual(["🥇", "🥈", "🥉", "4."]);
    expect(monthBounds("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthBounds("2028-02").to).toBe("2028-02-29");
    expect(prevMonth("2027-01")).toBe("2026-12");
    expect(rangeLabel("2026-12-01", "2026-12-31")).toBe("1 – 31 Dec 2026");
    expect(rangeLabel("2026-11-15", "2026-12-14")).toBe("15 Nov – 14 Dec 2026");
  });
});
