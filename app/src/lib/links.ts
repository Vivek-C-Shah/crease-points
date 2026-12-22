// CricHeroes' Share button gives short links like https://chshare.link/scorecard/qsz2FA.
// That page holds the real scorecard address and moves the browser on with a script, so the
// app swaps in the full address when a match is saved. The lookup runs on the phone.

const SHORT = /^https?:\/\/(www\.)?chshare\.link\//i;
const FULL = /^https?:\/\/(www\.)?cricheroes\.(com|in)\//i;

export function isShortLink(s: string): boolean {
  return SHORT.test(s.trim());
}

/** A CricHeroes link: a full cricheroes.com / cricheroes.in address or a chshare.link short link. */
export function isCricheroesUrl(s: string): boolean {
  return FULL.test(s.trim()) || isShortLink(s);
}

/** The full scorecard address inside a chshare.link page, or null if it isn't there. */
export function targetFromShortPage(html: string): string | null {
  const candidates = [
    /"link_data"\s*:\s*\{[^}]*?"url"\s*:\s*"([^"]+)"/.exec(html)?.[1],
    /<meta[^>]+property="og:url"[^>]+content="([^"]+)"/i.exec(html)?.[1],
  ];
  for (const c of candidates) {
    const url = c?.replace(/\\\//g, "/").replace(/&amp;/g, "&");
    if (url && FULL.test(url)) return url;
  }
  return null;
}

/** Full address for a short link; any other link, or a lookup that fails, comes back unchanged. */
export async function resolveShortLink(url: string, fetchFn: typeof fetch = fetch): Promise<string> {
  const s = url.trim();
  if (!isShortLink(s)) return s;
  try {
    const res = await fetchFn(s);
    if (!res.ok) return s;
    return targetFromShortPage(await res.text()) ?? s;
  } catch {
    // Refresh can still open the short link: the WebView follows its redirect.
    return s;
  }
}

/**
 * Points a match link at its scorecard tab. Match pages are /scorecard/<id>/<series>/<match>/<tab>,
 * and other tabs (summary, info, mvp...) don't have the full batting and bowling tables.
 */
export function scorecardTab(url: string): string {
  const m = /^(https?:\/\/[^/]+)\/scorecard\/(\d+)\/([^/?#]+)\/([^/?#]+)(?:\/([^/?#]+))?\/?(?:[?#].*)?$/i.exec(url.trim());
  if (!m || !FULL.test(url.trim())) return url.trim();
  if ((m[5] || "").toLowerCase() === "upcoming") return url.trim();
  return `${m[1]}/scorecard/${m[2]}/${m[3]}/${m[4]}/scorecard`;
}

/** What the app stores for a pasted link: short links expanded, then moved to the scorecard tab. */
export async function matchLink(url: string, fetchFn: typeof fetch = fetch): Promise<string> {
  return scorecardTab(await resolveShortLink(url, fetchFn));
}
