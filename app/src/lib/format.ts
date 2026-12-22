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

/** "2026-12" for the month containing an ISO date (default today). */
export function monthOf(iso: string = today()): string {
  return iso.slice(0, 7);
}

/** The month before "2026-01" is "2025-12". */
export function prevMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** First and last day of a month: "2026-02" -> 2026-02-01 .. 2026-02-28. */
export function monthBounds(ym: string): { from: string; to: string } {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, "0")}` };
}

/** "1 Dec 2026 – 31 Dec 2026" style label, shortened when both ends share month or year. */
export function rangeLabel(from: string, to: string): string {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  if (fy === ty && fm === tm) return `${fd} – ${td} ${MONTHS[tm - 1]} ${ty}`;
  if (fy === ty) return `${fd} ${MONTHS[fm - 1]} – ${td} ${MONTHS[tm - 1]} ${ty}`;
  return `${day(from)} – ${day(to)}`;
}
