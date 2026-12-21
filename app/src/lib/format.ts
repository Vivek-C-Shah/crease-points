const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** 12.0 -> "12", 7.5 -> "7.5", with a sign when asked. */
export function pts(n: number, signed = false): string {
  const s = Number.isInteger(n) ? String(n) : n.toFixed(1);
  return signed && n > 0 ? `+${s}` : s;
}

/** "2026-12-21" -> "21 Dec 2026". Parsed by hand so it never shifts with the timezone. */
export function day(iso: string | null | undefined): string {
  if (!iso) return "No date";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "2026-12" -> "December 2026" */
export function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  const full = ["January", "February", "March", "April", "May", "June", "July", "August", "September",
    "October", "November", "December"];
  return m ? `${full[m - 1]} ${y}` : ym;
}

export function today(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function matchTitle(m: { opponent: string | null }): string {
  return m.opponent ? `vs ${m.opponent}` : "Match";
}

/** Light check that a pasted link is a CricHeroes scorecard. */
export function isCricheroesUrl(s: string): boolean {
  return /^https?:\/\/(www\.)?cricheroes\.(com|in)\//i.test(s.trim());
}
