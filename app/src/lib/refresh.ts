// Builds the script injected into the CricHeroes page for Refresh, and reads what it sends back.
import { EXTRACTOR_SOURCE } from "./extractor-source";
import { ScorecardPayload } from "./schemas";

export type RefreshMessage = {
  type: "result";
  ok: boolean;
  error?: string;
  payload?: unknown;
  title: string;
  url: string;
  attempts: number;
  hasNextData: boolean;
  html?: string;
};

/**
 * The page renders its tables after load, so run the extractor once a second until it finds
 * a scorecard (or gives up), then post one message. With capture on, the rendered HTML is
 * sent too, for calibrating the extractor against real pages.
 */
export function buildInjection({ capture, maxAttempts = 25 }: { capture: boolean; maxAttempts?: number }): string {
  return `(function () {
  if (window.__creaseRunning) return;
  window.__creaseRunning = true;
  var SOURCE = ${JSON.stringify(EXTRACTOR_SOURCE)};
  var attempts = 0;
  function send(r) {
    var msg = {
      type: "result", ok: !!r.ok, error: r.error, payload: r.payload,
      title: document.title, url: location.href, attempts: attempts,
      hasNextData: !!document.getElementById("__NEXT_DATA__")
    };
    if (${capture ? "true" : "false"}) msg.html = "<!DOCTYPE html>\\n" + document.documentElement.outerHTML;
    try { sessionStorage.removeItem("__creaseHops"); } catch (e) {}
    window.ReactNativeWebView.postMessage(JSON.stringify(msg));
  }
  function attempt() {
    attempts++;
    var r;
    try {
      window.__creaseNoPost = true;
      r = JSON.parse((0, eval)(SOURCE));
    } catch (e) {
      r = { ok: false, error: String(e && e.message || e) };
    }
    if (r.redirect) {
      // Wrong tab (e.g. the match summary): move to the scorecard tab; the script runs again there.
      var hops = 0;
      try { hops = +sessionStorage.getItem("__creaseHops") || 0; sessionStorage.setItem("__creaseHops", String(hops + 1)); } catch (e) {}
      if (hops < 2) { window.__creaseRunning = false; location.replace(r.redirect); return; }
    }
    if (r.ok || attempts >= ${maxAttempts}) { window.__creaseRunning = false; send(r); }
    else setTimeout(attempt, 1000);
  }
  if (document.readyState === "complete") setTimeout(attempt, 500);
  else window.addEventListener("load", function () { setTimeout(attempt, 500); });
})();
true;`;
}

export function parseMessage(raw: string): RefreshMessage | null {
  try {
    const m = JSON.parse(raw);
    return m && m.type === "result" ? (m as RefreshMessage) : null;
  } catch {
    return null;
  }
}

/** Validates the extractor's payload; returns a readable reason when it can't be used. */
export function readPayload(m: RefreshMessage): { payload: ScorecardPayload } | { error: string } {
  if (!m.ok) return { error: m.error || "No scorecard found on the page" };
  const r = ScorecardPayload.safeParse(m.payload);
  if (!r.success) return { error: "The scorecard came back in an unexpected shape" };
  const empty = r.data.innings.every((i) => i.batting.length === 0 && i.bowling.length === 0);
  if (empty) return { error: "Found the scorecard but no batting or bowling rows" };
  return { payload: r.data };
}

/** Which innings name is ours: exact CricHeroes name first, then a loose contains match. */
export function guessOurTeam(teams: string[], cricheroesName: string | null, appName: string): string | null {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const want of [cricheroesName, appName]) {
    if (!want) continue;
    const exact = teams.find((t) => norm(t) === norm(want));
    if (exact) return exact;
  }
  for (const want of [cricheroesName, appName]) {
    if (!want) continue;
    const loose = teams.find((t) => norm(t).includes(norm(want)) || norm(want).includes(norm(t)));
    if (loose) return loose;
  }
  return null;
}

/** Accepts a bare payload, {payload}, or the extractor's {ok, payload} output. */
export function parsePasted(text: string): { payload: ScorecardPayload } | { error: string } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { error: "That isn't valid JSON. Check for a missing comma or quote." };
  }
  const obj = json as { payload?: unknown };
  const candidate = obj && typeof obj === "object" && "payload" in obj ? obj.payload : json;
  const r = ScorecardPayload.safeParse(candidate);
  if (!r.success) {
    const first = r.error.issues[0];
    return { error: `${first.path.join(".") || "scorecard"}: ${first.message}` };
  }
  return { payload: r.data };
}
