// Ranks the team's leaderboard by total points or by one part of the game.
import type { BoardRow } from "./schemas";

export type RankBy = "total" | "batting" | "bowling" | "fielding" | "avg";

export const RANK_BY: { key: RankBy; label: string }[] = [
  { key: "total", label: "Total" },
  { key: "batting", label: "Batting" },
  { key: "bowling", label: "Bowling" },
  { key: "fielding", label: "Fielding" },
  { key: "avg", label: "Per match" },
];

export function scoreOf(r: BoardRow, by: RankBy): number {
  if (by === "total") return r.points;
  if (by === "avg") return r.avg;
  return r.by_category[by] ?? 0;
}

/** Competition ranking (1, 1, 3) on the chosen score; ties ordered by name. */
export function rankBoard(rows: BoardRow[], by: RankBy): (BoardRow & { place: number; score: number })[] {
  const sorted = rows
    .map((r) => ({ ...r, score: scoreOf(r, by), place: 0 }))
    .sort((a, b) => b.score - a.score || a.display_name.localeCompare(b.display_name));
  sorted.forEach((r, i) => {
    r.place = i && sorted[i - 1].score === r.score ? sorted[i - 1].place : i + 1;
  });
  return sorted;
}

export function medal(place: number): string {
  return place === 1 ? "🥇" : place === 2 ? "🥈" : place === 3 ? "🥉" : `${place}.`;
}
