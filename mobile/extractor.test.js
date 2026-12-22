// Runs scorecard-extractor.js on every saved page in fixtures/ under jsdom.
//   npm install && npm test
//
// Fixture files, by stem:
//   <stem>.html           the saved page (from the app's "Save page" capture, or Chrome "Save as")
//   <stem>.json           optional capture metadata: {"url": "..."} sets location for the page
//   <stem>.expected.json  optional expected ScorecardPayload; compared exactly when present
// Without an expected file the test only checks that every innings has batters and bowlers,
// and prints what came out so it can be reviewed and saved as <stem>.expected.json.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const DIR = path.join(__dirname, "fixtures");
const SOURCE = fs.readFileSync(path.join(__dirname, "scorecard-extractor.js"), "utf8");

function extract(html, url, source) {
  const dom = new JSDOM(html, { url, runScripts: "outside-only" });
  if (source) dom.window.__creaseSource = source;
  // jsdom has no layout, so innerText is missing; textContent keeps the newlines we split on.
  Object.defineProperty(dom.window.HTMLElement.prototype, "innerText", {
    get() { return this.textContent; },
  });
  return JSON.parse(dom.window.eval(SOURCE));
}

function readJson(file) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
}

const stems = fs.readdirSync(DIR).filter((f) => f.endsWith(".html")).map((f) => f.slice(0, -5));

for (const stem of stems) {
  test(`extracts ${stem}`, () => {
    const meta = readJson(path.join(DIR, `${stem}.json`)) || {};
    const url = meta.url || "https://cricheroes.com/scorecard/0/fixture/match/scorecard";
    const out = extract(fs.readFileSync(path.join(DIR, `${stem}.html`), "utf8"), url);
    assert.equal(out.ok, true, `extractor failed: ${out.error}`);

    // Pages with embedded data must give the same scorecard from the rendered tables too
    // (runs drawn as images are worked out from strike rate and economy).
    // Skipped when the page was captured before its tables were drawn.
    const tables = out.from === "data" ? extract(fs.readFileSync(path.join(DIR, `${stem}.html`), "utf8"), url, "tables") : null;
    if (tables && tables.ok) {
      const stats = (p) => p.innings.map((i) => ({ batting: i.batting, bowling: i.bowling }));
      assert.deepEqual(stats(tables.payload), stats(out.payload), "tables disagree with embedded data");
    }

    const expected = readJson(path.join(DIR, `${stem}.expected.json`));
    if (expected) {
      assert.deepEqual(out.payload, expected);
      return;
    }
    console.log(`\n--- ${stem} (no expected file yet) ---\n${JSON.stringify(out.payload, null, 1)}`);
    assert.ok(out.payload.innings.length >= 1, "no innings found");
    for (const inn of out.payload.innings) {
      assert.ok(inn.batting.length > 0, `${inn.batting_team}: no batters`);
      assert.ok(inn.bowling.length > 0, `${inn.batting_team}: no bowlers`);
    }
  });
}

test("explains that an upcoming match has no scorecard", () => {
  const out = extract(
    "<html><head><title>A vs B - Upcoming Cricket Match on CricHeroes</title></head><body><h1>A vs B</h1></body></html>",
    "https://cricheroes.com/scorecard/1/series/a-vs-b/upcoming",
  );
  assert.equal(out.ok, false);
  assert.match(out.error, /not been played yet/);
});

test("keeps the generic error for other pages without a scorecard", () => {
  const out = extract("<html><head><title>Something</title></head><body></body></html>",
    "https://cricheroes.com/scorecard/1/series/a-vs-b/scorecard");
  assert.equal(out.error, "No scorecard tables found");
});

test("asks for the scorecard tab instead of reading the match summary", () => {
  // The summary tab has a top performers card with the same R/B/4s headers as a scorecard.
  const html = "<html><head><title>MCC XI vs Bajrang XI</title></head><body><table>" +
    "<tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th></tr>" +
    "<tr><td>Hiren Patel</td><td>39</td><td>18</td><td>4</td><td>3</td></tr></table></body></html>";
  const out = extract(html, "https://cricheroes.com/scorecard/28608786/individual/mcc-xi-vs-bajrang-xi/summary");
  assert.equal(out.ok, false);
  assert.equal(out.redirect, "https://cricheroes.com/scorecard/28608786/individual/mcc-xi-vs-bajrang-xi/scorecard");
  const bare = extract(html, "https://cricheroes.in/scorecard/28608786/individual/mcc-xi-vs-bajrang-xi");
  assert.equal(bare.redirect, "https://cricheroes.in/scorecard/28608786/individual/mcc-xi-vs-bajrang-xi/scorecard");
  const tab = extract(html, "https://cricheroes.com/scorecard/28608786/individual/mcc-xi-vs-bajrang-xi/scorecard");
  assert.equal(tab.ok, true);
  assert.equal(tab.payload.innings[0].batting[0].runs, 39);
});
