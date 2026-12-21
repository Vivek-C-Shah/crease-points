import { Text, View } from "react-native";

import { pts } from "@/lib/format";
import type { BoardRow } from "@/lib/schemas";

import { C, GAP, R } from "./theme";
import { Muted } from "./ui";

export const CATS = ["batting", "bowling", "fielding", "other"] as const;
const CAT_LABEL: Record<string, string> = { batting: "Batting", bowling: "Bowling", fielding: "Fielding", other: "Other" };

/** Stacked bar of positive points per category. Penalties are shown as text, not bars. */
export function CategoryBar({ values, height = 10 }: { values: Record<string, number>; height?: number }) {
  const parts = CATS.map((c) => ({ c, v: Math.max(0, values[c] ?? 0) })).filter((p) => p.v > 0);
  const total = parts.reduce((a, p) => a + p.v, 0);
  return (
    <View style={{ flexDirection: "row", height, borderRadius: height / 2, overflow: "hidden", backgroundColor: C.line, gap: 2 }}>
      {total > 0 ? parts.map((p) => <View key={p.c} style={{ flex: p.v, backgroundColor: C.cat[p.c] }} />) : null}
    </View>
  );
}

export function CategoryLegend({ values }: { values: Record<string, number> }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP.md }}>
      {CATS.map((c) => (
        <View key={c} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: C.cat[c] }} />
          <Muted>
            {CAT_LABEL[c]} <Text style={{ color: C.ink, fontWeight: "700" }}>{pts(values[c] ?? 0)}</Text>
          </Muted>
        </View>
      ))}
    </View>
  );
}

const MEDAL = [C.gold, C.silver, C.bronze];

export function Podium({ rows }: { rows: BoardRow[] }) {
  // Visual order 2-1-3; ties can put several players on one rank, so show the first three rows.
  const top = rows.slice(0, 3);
  const order = top.length === 3 ? [top[1], top[0], top[2]] : top;
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: GAP.sm }}>
      {order.map((r) => {
        const color = MEDAL[Math.min(r.rank, 3) - 1];
        const tall = r.rank === 1 ? 120 : r.rank === 2 ? 96 : 80;
        return (
          <View key={r.player_id} style={{ flex: 1, alignItems: "center", gap: 6 }}>
            <Text numberOfLines={1} style={{ fontWeight: "700", color: C.ink, fontSize: 15 }}>
              {r.display_name}
            </Text>
            <View
              style={{
                width: "100%",
                height: tall,
                backgroundColor: color + "22",
                borderTopLeftRadius: R.md,
                borderTopRightRadius: R.md,
                borderTopWidth: 4,
                borderColor: color,
                alignItems: "center",
                justifyContent: "center",
                gap: 2,
              }}>
              <Text style={{ fontSize: 13, fontWeight: "700", color }}>#{r.rank}</Text>
              <Text style={{ fontSize: 22, fontWeight: "800", color: C.ink, fontVariant: ["tabular-nums"] }}>{pts(r.points)}</Text>
              <Muted style={{ fontSize: 12 }}>{r.matches} {r.matches === 1 ? "match" : "matches"}</Muted>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** Simple vertical bars of team points per match, newest on the right. */
export function TrendBars({ values }: { values: { key: string; value: number }[] }) {
  const max = Math.max(1, ...values.map((v) => Math.abs(v.value)));
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", height: 72, gap: 4 }}>
      {values.map((v) => (
        <View
          key={v.key}
          style={{
            flex: 1,
            maxWidth: 28,
            height: Math.max(3, (Math.abs(v.value) / max) * 72),
            backgroundColor: v.value >= 0 ? C.primary : C.minus,
            borderRadius: 4,
          }}
        />
      ))}
    </View>
  );
}
