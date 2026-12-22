/**
 * CreasePoints scorecard extractor.
 *
 * Injected into a react-native-webview that has the CricHeroes scorecard page open
 * on the admin's phone (real device, real browser, so no Cloudflare block).
 * Builds a ScorecardPayload (see backend/app/adapters/scorecard.py) and posts it back to the app.
 *
 * Two sources, best first (calibrated on a real page, December 2026):
 *  1. The scorecard data Next.js embeds in the page (`self.__next_f.push([1, "..."])` scripts).
 *     Each innings is an object with teamName, inning, batting[], bowling[] and to_be_bat[],
 *     carrying exact runs, balls, dismissals and player ids.
 *  2. The rendered tables. CricHeroes draws the batting R and bowling R cells as <canvas>
 *     images, so runs are worked out from strike rate x balls / 100 and runs conceded from
 *     economy x balls / 6 (both shown to 2 decimals, so rounding gives the exact number).
 *
 * Match pages are /scorecard/<id>/<series>/<match>/<tab>. Only the scorecard tab has the
 * full tables, so on any other tab this returns a `redirect` to it instead of reading.
 */
(function () {
  const txt = (el) => (el ? (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim() : "");
  const num = (s) => { const n = parseFloat(String(s).replace(/[^\d.]/g, "")); return isNaN(n) ? 0 : n; };
  // CricHeroes data has a mangled marker (U+FFFD, probably a keeper dagger) before some names.
  const clean = (s) => String(s || "").replace(/[\uFFFD\u2020]/g, "").replace(/\s+/g, " ").trim();
  // Player names without the captain / keeper tags CricHeroes adds: "Gaurav Pandey (c & wk)".
  const person = (s) => clean(s).replace(/\s*\((?:c|vc|wk|c\s*&\s*wk|wk\s*&\s*c)\)\s*$/i, "");
  const post = (msg) => {
    // The app sets __creaseNoPost while it retries on a page that is still rendering.
    if (window.ReactNativeWebView && !window.__creaseNoPost) window.ReactNativeWebView.postMessage(msg);
    return msg;
  };

  const parts = location.pathname.split("/").filter(Boolean);
  if (parts[0] === "scorecard" && /^\d+$/.test(parts[1] || "") && parts.length >= 4) {
    const tab = parts.length >= 5 ? parts[4].toLowerCase() : "";
    if (tab !== "scorecard" && tab !== "upcoming") {
      const redirect = location.origin + "/" + parts.slice(0, 4).concat("scorecard").join("/");
      return post(JSON.stringify({ ok: false, error: `Opened the ${tab || "match"} page, not the scorecard tab`, redirect, title: document.title }));
    }
  }

  function teamsFromTitle() {
    const m = document.title.match(/(.+?)\s+vs\.?\s+(.+?)(?:\s+[-|]|$)/i);
    return m ? [m[1].trim(), m[2].trim()] : [];
  }

  // ---------- 1. Embedded Next.js data ----------

  function flightText() {
    let out = "";
    for (const s of Array.from(document.querySelectorAll("script"))) {
      const m = (s.textContent || "").match(/self\.__next_f\.push\((\[[\s\S]*\])\)\s*;?\s*$/);
      if (!m) continue;
      try {
        const arr = JSON.parse(m[1]);
        if (typeof arr[1] === "string") out += arr[1];
      } catch (e) { /* not a data chunk */ }
    }
    return out;
  }

  /** Parses the JSON object that starts at text[start] ("{"), respecting strings. */
  function objectAt(text, start) {
    let depth = 0, inStr = false;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (inStr) {
        if (c === "\\") i++;
        else if (c === '"') inStr = false;
      } else if (c === '"') inStr = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) {
        try { return JSON.parse(text.slice(start, i + 1)); } catch (e) { return null; }
      }
    }
    return null;
  }

  function fromEmbeddedData() {
    const text = flightText();
    if (!text) return null;
    const found = new Map();
    const re = /\{"team_id":\d+,"inning":\{/g;
    let m;
    while ((m = re.exec(text))) {
      const o = objectAt(text, m.index);
      if (!o || !Array.isArray(o.batting) || !Array.isArray(o.bowling) || !o.inning) continue;
      const key = `${o.inning.inning}-${o.team_id}`;
      if (!found.has(key)) found.set(key, o);
    }
    const raw = Array.from(found.values()).sort((a, b) => (a.inning.inning || 0) - (b.inning.inning || 0));
    if (!raw.length) return null;
    const names = Array.from(new Set(raw.map((o) => clean(o.teamName)).filter(Boolean)));
    const all = names.length >= 2 ? names : names.concat(teamsFromTitle().filter((t) => !names.some((n) => n.toLowerCase() === t.toLowerCase())));
    return raw.map((o) => {
      const battingTeam = clean(o.teamName);
      return {
        batting_team: battingTeam,
        bowling_team: all.find((t) => t.toLowerCase() !== battingTeam.toLowerCase()) || "",
        batting: o.batting.map((b) => ({
          name: person(b.name), player_ref: b.player_id ? String(b.player_id) : null,
          dismissal: clean(b.how_to_out),
          runs: num(b.runs), balls: num(b.balls), fours: num(b["4s"]), sixes: num(b["6s"]),
        })),
        bowling: o.bowling.map((w) => ({
          name: person(w.name), player_ref: w.player_id ? String(w.player_id) : null,
          overs: num(w.balls) ? `${num(w.overs)}.${num(w.balls)}` : String(num(w.overs)),
          maidens: num(w.maidens), runs: num(w.runs), wickets: num(w.wickets),
          wides: num(w.wide), no_balls: num(w.noball),
        })),
        did_not_bat: (o.to_be_bat || []).map((p) => person(p.name)).filter(Boolean),
      };
    });
  }

  // ---------- 2. Rendered tables ----------

  const HEADERS = {
    bat: { runs: /^r$/i, balls: /^b$/i, fours: /^4s$/i, sixes: /^6s$/i, sr: /^sr$/i },
    bowl: { overs: /^o$/i, maidens: /^m$/i, runs: /^r$/i, wickets: /^w$/i, wides: /^(wd|wides?)$/i, no_balls: /^(nb|no.?balls?)$/i, eco: /^(eco|econ|er)$/i },
  };

  function rowsOf(root) {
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

  /** A number cell, or null when it is drawn as an image or left empty. */
  function cellNum(cell) {
    if (!cell || cell.querySelector("canvas, img, svg")) return null;
    const t = txt(cell);
    return t === "" ? null : num(t);
  }

  const ballsOf = (overs) => { const [o, b] = String(overs).split("."); return num(o) * 6 + num(b || 0); };

  function fromTables() {
    const teams = teamsFromTitle();
    const innings = [];
    let current = null;
    for (const table of Array.from(document.querySelectorAll("table, [role=table], [role=grid]"))) {
      const rows = rowsOf(table);
      if (rows.length < 2) continue;
      const kind = classify(rows[0]);
      if (!kind) continue;
      const body = rows.slice(1).filter((r) => r.length >= 3);
      const at = (r, k) => (kind.idx[k] >= 0 ? r[kind.idx[k]] : null);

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
          // Name and dismissal are stacked in the first cell, or the dismissal has its own cell
          // (CricHeroes repeats the name in a second cell, then the dismissal).
          const lines = (r[0].innerText || r[0].textContent || "").split("\n").map((s) => s.trim()).filter(Boolean);
          const name = person(lines[0] || first);
          let dismissal = lines.length > 1 ? lines.slice(1).join(" ") : "";
          for (let i = 1; !dismissal && i < kind.idx.runs; i++) {
            const t = txt(r[i]);
            if (t && person(t) !== name) dismissal = t;
          }
          const balls = cellNum(at(r, "balls")) || 0;
          let runs = cellNum(at(r, "runs"));
          if (runs === null) runs = Math.round((cellNum(at(r, "sr")) || 0) * balls / 100);
          current.batting.push({
            name, player_ref: playerRef(r[0]), dismissal: clean(dismissal),
            runs, balls, fours: cellNum(at(r, "fours")) || 0, sixes: cellNum(at(r, "sixes")) || 0,
          });
        }
      } else if (current) {
        for (const r of body) {
          const overs = txt(at(r, "overs")) || "0";
          let runs = cellNum(at(r, "runs"));
          if (runs === null) runs = Math.round((cellNum(at(r, "eco")) || 0) * ballsOf(overs) / 6);
          current.bowling.push({
            name: person((r[0].innerText || r[0].textContent || "").split("\n")[0]), player_ref: playerRef(r[0]),
            overs, maidens: cellNum(at(r, "maidens")) || 0, runs,
            wickets: cellNum(at(r, "wickets")) || 0, wides: cellNum(at(r, "wides")) || 0, no_balls: cellNum(at(r, "no_balls")) || 0,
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
        m[1].split(",").map((s) => person(s)).filter(Boolean).forEach((n) => {
          if (!target.did_not_bat.includes(n)) target.did_not_bat.push(n);
        });
      }
    });
    return innings;
  }

  // window.__creaseSource = "tables" forces the fallback (used by tests to cross-check).
  let innings = window.__creaseSource === "tables" ? null : fromEmbeddedData();
  const source = innings && innings.length ? "data" : "tables";
  if (source === "tables") innings = fromTables();

  const idMatch = location.pathname.match(/scorecard\/(\d+)/);
  const payload = { source: "cricheroes", match_ref: idMatch ? idMatch[1] : null, url: location.href, innings };
  const upcoming = /\/upcoming\/?$/.test(location.pathname) || /\bupcoming\b/i.test(document.title);
  const error = upcoming
    ? "This match has not been played yet, so CricHeroes has no scorecard for it"
    : "No scorecard tables found";
  return post(JSON.stringify(innings.length ? { ok: true, payload, from: source } : { ok: false, error, title: document.title }));
})();
