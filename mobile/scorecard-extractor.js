/**
 * CreasePoints scorecard extractor.
 *
 * Injected into a react-native-webview that has the CricHeroes scorecard page open
 * on the admin's phone (real device, real browser, so no Cloudflare block).
 * Reads the rendered batting / bowling tables and posts a ScorecardPayload
 * (see backend/app/adapters/scorecard.py) back to the app.
 *
 * Usage in Expo:
 *   <WebView source={{ uri: scorecardUrl }}
 *            injectedJavaScript={EXTRACTOR_SOURCE}
 *            onMessage={e => api.ingest(matchId, JSON.parse(e.nativeEvent.data))} />
 *
 * CALIBRATE: header labels and layout are matched loosely. Check against a few
 * real CricHeroes scorecards and adjust HEADERS / findTeamFor if needed.
 */
(function () {
  const HEADERS = {
    bat: { runs: /^r$/i, balls: /^b$/i, fours: /^4s$/i, sixes: /^6s$/i },
    bowl: { overs: /^o$/i, maidens: /^m$/i, runs: /^r$/i, wickets: /^w$/i, wides: /^(wd|wides?)$/i, no_balls: /^(nb|no.?balls?)$/i },
  };
  const txt = (el) => (el ? (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim() : "");
  const num = (s) => { const n = parseFloat(String(s).replace(/[^\d.]/g, "")); return isNaN(n) ? 0 : n; };

  function rowsOf(root) {
    // Real <table>s, or div grids where each row has role=row / repeated children.
    const trs = root.querySelectorAll("tr, [role=row]");
    return Array.from(trs).map((r) => Array.from(r.querySelectorAll("th, td, [role=cell], [role=columnheader]")));
  }

  function classify(headerCells) {
    const labels = headerCells.map(txt);
    const map = (spec) => {
      const idx = {};
      for (const [k, re] of Object.entries(spec)) idx[k] = labels.findIndex((l) => re.test(l));
      return idx;
    };
    const bat = map(HEADERS.bat), bowl = map(HEADERS.bowl);
    if (bat.runs >= 0 && bat.balls >= 0 && bat.fours >= 0) return { type: "bat", idx: bat };
    if (bowl.overs >= 0 && bowl.wickets >= 0 && bowl.runs >= 0) return { type: "bowl", idx: bowl };
    return null;
  }

  function playerRef(cell) {
    const a = cell && cell.querySelector("a[href]");
    const m = a && a.getAttribute("href").match(/player-profile\/(\d+)/);
    return m ? m[1] : null;
  }

  function teamsFromTitle() {
    const m = document.title.match(/(.+?)\s+vs\.?\s+(.+?)(?:\s+[-|]|$)/i);
    return m ? [m[1].trim(), m[2].trim()] : [];
  }

  function findTeamFor(table, teams) {
    let el = table;
    for (let hops = 0; el && hops < 40; hops++) {
      el = el.previousElementSibling || el.parentElement;
      const t = txt(el).toLowerCase();
      if (t.length > 300) continue;
      const hit = teams.find((n) => t.includes(n.toLowerCase()));
      if (hit) return hit;
    }
    return null;
  }

  // Match pages are /scorecard/<id>/<series>/<match>/<tab>. Other tabs (summary, info, mvp...)
  // show "top performer" cards with the same R/B/4s headers, which would be misread as a
  // scorecard, so ask to be moved to the scorecard tab instead of reading them.
  const parts = location.pathname.split("/").filter(Boolean);
  if (parts[0] === "scorecard" && /^\d+$/.test(parts[1] || "") && parts.length >= 4) {
    const tab = parts.length >= 5 ? parts[4].toLowerCase() : "";
    if (tab !== "scorecard" && tab !== "upcoming") {
      const redirect = location.origin + "/" + parts.slice(0, 4).concat("scorecard").join("/");
      const msg = JSON.stringify({ ok: false, error: `Opened the ${tab || "match"} page, not the scorecard tab`, redirect, title: document.title });
      if (window.ReactNativeWebView && !window.__creaseNoPost) window.ReactNativeWebView.postMessage(msg);
      return msg;
    }
  }

  const teams = teamsFromTitle();
  const innings = [];
  let current = null;

  const tables = Array.from(document.querySelectorAll("table, [role=table], [role=grid]"));
  for (const table of tables) {
    const rows = rowsOf(table);
    if (rows.length < 2) continue;
    const kind = classify(rows[0]);
    if (!kind) continue;
    const body = rows.slice(1).filter((r) => r.length >= 3);

    if (kind.type === "bat") {
      const battingTeam = findTeamFor(table, teams) || teams[innings.length % 2] || `Team ${innings.length + 1}`;
      current = {
        batting_team: battingTeam,
        bowling_team: teams.find((t) => t !== battingTeam) || "",
        batting: [], bowling: [], did_not_bat: [],
      };
      innings.push(current);
      for (const r of body) {
        const first = txt(r[0]);
        if (/^(extras|total|did not bat|yet to bat|fall of wickets)/i.test(first)) continue;
        // Name and dismissal are often stacked in the first cell, or split into two cells.
        const lines = (r[0].innerText || "").split("\n").map((s) => s.trim()).filter(Boolean);
        const dismissal = lines.length > 1 ? lines.slice(1).join(" ") : (kind.idx.runs > 1 ? txt(r[1]) : "");
        current.batting.push({
          name: lines[0] || first, player_ref: playerRef(r[0]), dismissal,
          runs: num(txt(r[kind.idx.runs])), balls: num(txt(r[kind.idx.balls])),
          fours: num(txt(r[kind.idx.fours])), sixes: num(txt(r[kind.idx.sixes])),
        });
      }
    } else if (current) {
      for (const r of body) {
        const g = (k) => (kind.idx[k] >= 0 ? txt(r[kind.idx[k]]) : "0");
        current.bowling.push({
          name: (r[0].innerText || "").split("\n")[0].trim(), player_ref: playerRef(r[0]),
          overs: g("overs") || "0", maidens: num(g("maidens")), runs: num(g("runs")),
          wickets: num(g("wickets")), wides: num(g("wides")), no_balls: num(g("no_balls")),
        });
      }
    }
  }

  // "Did not bat" / "Yet to bat" lines are usually plain text under the batting table.
  document.querySelectorAll("div, p, span").forEach((el) => {
    const t = txt(el);
    const m = t.match(/^(?:did not bat|yet to bat)\s*:?\s*(.+)$/i);
    if (m && t.length < 400 && innings.length) {
      const target = innings.find((i) => findTeamFor(el, [i.batting_team])) || innings[innings.length - 1];
      m[1].split(",").map((s) => s.trim()).filter(Boolean).forEach((n) => {
        if (!target.did_not_bat.includes(n)) target.did_not_bat.push(n);
      });
    }
  });

  const idMatch = location.pathname.match(/scorecard\/(\d+)/);
  const payload = { source: "cricheroes", match_ref: idMatch ? idMatch[1] : null, url: location.href, innings };
  const upcoming = /\/upcoming\/?$/.test(location.pathname) || /\bupcoming\b/i.test(document.title);
  const error = upcoming
    ? "This match has not been played yet, so CricHeroes has no scorecard for it"
    : "No scorecard tables found";
  const msg = JSON.stringify(innings.length ? { ok: true, payload } : { ok: false, error, title: document.title });
  // The app sets __creaseNoPost while it retries on a page that is still rendering.
  if (window.ReactNativeWebView && !window.__creaseNoPost) window.ReactNativeWebView.postMessage(msg);
  return msg;
})();
