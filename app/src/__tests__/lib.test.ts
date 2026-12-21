import { errorMessage } from "@/lib/api";
import { changedCells } from "@/lib/fieldsheet";
import { day, isCricheroesUrl, isIsoDate, monthLabel, pts } from "@/lib/format";
import { guessOurTeam, parsePasted, readPayload, type RefreshMessage } from "@/lib/refresh";
import { categoryOf, describe as describeRule, newRuleId } from "@/lib/rules";

describe("format", () => {
  it("formats points", () => {
    expect(pts(12)).toBe("12");
    expect(pts(7.5)).toBe("7.5");
    expect(pts(5, true)).toBe("+5");
    expect(pts(-5, true)).toBe("-5");
    expect(pts(0, true)).toBe("0");
  });
  it("formats dates without timezone drift", () => {
    expect(day("2026-12-01")).toBe("1 Dec 2026");
    expect(day("2026-12-21T23:59:00Z")).toBe("21 Dec 2026");
    expect(day(null)).toBe("No date");
    expect(monthLabel("2026-02")).toBe("February 2026");
  });
  it("validates dates and links", () => {
    expect(isIsoDate("2026-02-28")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("21-12-2026")).toBe(false);
    expect(isCricheroesUrl("https://cricheroes.com/scorecard/1/x")).toBe(true);
    expect(isCricheroesUrl("https://example.com/scorecard")).toBe(false);
  });
});

describe("errorMessage", () => {
  it("reads FastAPI string and validation errors", () => {
    expect(errorMessage({ detail: "Match is published. Reopen it first." }, 409)).toBe("Match is published. Reopen it first.");
    expect(errorMessage({ detail: [{ loc: ["body", "phone"], msg: "Field required" }] }, 422)).toBe("phone: Field required");
    expect(errorMessage(null, 500)).toBe("Request failed (500)");
    expect(errorMessage(null, 0)).toMatch(/server/);
  });
});

describe("field sheet", () => {
  it("sends only changed cells, including cleared ones", () => {
    const server = { p1: { drop: 1, mis: 0 }, p2: { drop: 0, mis: 2 } };
    const local = { p1: { drop: 1, mis: 1 }, p2: { mis: 0 }, p3: { drop: 0 } };
    expect(changedCells(server, local)).toEqual({ p1: { mis: 1 }, p2: { mis: 0 } });
  });
});

describe("refresh", () => {
  const ok = (payload: unknown): RefreshMessage => ({
    type: "result", ok: true, payload, title: "", url: "", attempts: 1, hasNextData: false,
  });
  const innings = { batting_team: "A", bowling_team: "B", batting: [{ name: "X", runs: 5 }], bowling: [] };

  it("accepts a good payload and fills defaults", () => {
    const r = readPayload(ok({ source: "cricheroes", innings: [innings] }));
    expect("payload" in r && r.payload.innings[0].batting[0]).toMatchObject({ balls: 0, dismissal: "" });
  });
  it("explains failures", () => {
    expect(readPayload({ ...ok(null), ok: false, error: "No scorecard tables found" })).toEqual({ error: "No scorecard tables found" });
    expect("error" in readPayload(ok({ innings: [] }))).toBe(true);
    expect(readPayload(ok({ innings: [{ ...innings, batting: [] }] }))).toEqual({
      error: "Found the scorecard but no batting or bowling rows",
    });
  });
  it("guesses our side", () => {
    expect(guessOurTeam(["Spartans XI", "Rivals"], "Spartans XI", "Spartans")).toBe("Spartans XI");
    expect(guessOurTeam(["SPARTANS XI", "Rivals"], null, "Spartans")).toBe("SPARTANS XI");
    expect(guessOurTeam(["Lions", "Rivals"], null, "Spartans")).toBeNull();
  });
  it("parses pasted JSON in every accepted shape", () => {
    const payload = { innings: [innings] };
    expect("payload" in parsePasted(JSON.stringify(payload))).toBe(true);
    expect("payload" in parsePasted(JSON.stringify({ ok: true, payload }))).toBe(true);
    expect(parsePasted("{nope")).toEqual({ error: expect.stringMatching(/valid JSON/) });
    expect(parsePasted(JSON.stringify({ innings: [{ batting_team: "A" }] }))).toEqual({
      error: expect.stringContaining("innings.0.bowling_team"),
    });
  });
});

describe("rules", () => {
  it("infers categories like the backend", () => {
    expect(categoryOf({ id: "a", label: "", kind: "manual", points: -5 })).toBe("fielding");
    expect(categoryOf({ id: "a", label: "", kind: "per_unit", metric: "sixes", points: 2 })).toBe("batting");
    expect(categoryOf({ id: "a", label: "", kind: "threshold", metric: "economy", op: "<", value: 7, points: 5 })).toBe("bowling");
    expect(categoryOf({ id: "a", label: "", kind: "per_unit", metric: "run_outs", points: 5 })).toBe("fielding");
    expect(categoryOf({ id: "a", label: "", kind: "per_unit", metric: "sixes", points: 2, category: "other" })).toBe("other");
  });
  it("describes rules", () => {
    expect(describeRule({ id: "s", label: "", kind: "per_unit", metric: "sixes", points: 2 })).toBe("+2 per six");
    expect(describeRule({ id: "c", label: "", kind: "per_unit", metric: "catches", points: 5 })).toBe("+5 per catch");
    expect(describeRule({ id: "s", label: "", kind: "slab", metric: "runs", slabs: [{ min: 15, points: 5 }, { min: 30, points: 10 }] })).toBe(
      "15: +5, 30: +10",
    );
    expect(
      describeRule({ id: "w", label: "", kind: "threshold", metric: "extras_bowled", op: ">=", value: { from: "overs_bowled_ceil", min: 2 }, points: -5 }),
    ).toBe("-5 when wides + no-balls >= Overs bowled (rounded up) (min 2)");
  });
  it("makes unique ids", () => {
    expect(newRuleId("Direct hit!", "manual", [])).toBe("manual_direct_hit");
    expect(newRuleId("Duck", "threshold", ["duck", "duck_2"])).toBe("duck_3");
  });
});
