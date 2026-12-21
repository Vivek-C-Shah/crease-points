export type Counts = Record<string, Record<string, number>>;

/** Only the cells that differ from what the server has, so a save never touches the rest. */
export function changedCells(server: Counts, local: Counts): Counts {
  const out: Counts = {};
  for (const [pid, rules] of Object.entries(local)) {
    for (const [rid, n] of Object.entries(rules)) {
      if ((server[pid]?.[rid] ?? 0) !== n) (out[pid] ??= {})[rid] = n;
    }
  }
  return out;
}
