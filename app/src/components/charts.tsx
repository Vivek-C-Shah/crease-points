import { LinearGradient } from "expo-linear-gradient";
import { Text, View } from "react-native";

import { pts } from "@/lib/format";
import type { BoardRow } from "@/lib/schemas";

import { Bob, GrowBar } from "./cricket";
import { Icon } from "./icon";
import { C, F, GAP, R } from "./theme";
import { Avatar } from "./ui";

export const CATS = ["batting", "bowling", "fielding", "other"] as const;
const CAT_LABEL: Record<string, string> = { batting: "Batting", bowling: "Bowling", fielding: "Fielding", other: "Other" };

/** Stacked bar of positive points per category. Penalties are shown as text, not bars. */
export function CategoryBar({ values, height = 10, track = "#F1EADC" }: { values: Record<string, number>; height?: number; track?: string }) {
  const parts = CATS.map((c) => ({ c, v: Math.max(0, values[c] ?? 0) })).filter((p) => p.v > 0);
  const total = parts.reduce((a, p) => a + p.v, 0);
  return (
    <View style={{ flexDirection: "row", height, borderRadius: height / 2, overflow: "hidden", backgroundColor: track, gap: 2 }}>
      {total > 0 ? parts.map((p) => <View key={p.c} style={{ flex: p.v, backgroundColor: C.cat[p.c] }} />) : null}
    </View>
  );
}

export function CategoryLegend({ values, light }: { values: Record<string, number>; light?: boolean }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP.md }}>
      {CATS.map((c) => (
        <View key={c} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.cat[c] }} />
          <Text style={{ color: light ? C.navySoft : C.muted, fontSize: 14 }}>
            {CAT_LABEL[c]} <Text style={{ color: light ? "#FFFFFF" : C.ink, fontWeight: "800" }}>{pts(values[c] ?? 0)}</Text>
          </Text>
        </View>
      ))}
    </View>
  );
}

const MEDAL = [C.gold, C.silver, C.bronze];
const BAR: [string, string][] = [
  ["#FFD54A", "#F5B700"],
  ["#D9DFE8", "#A7B1C2"],
  ["#E9A774", "#CD7F43"],
];

export function Podium({ rows }: { rows: BoardRow[] }) {
  // Visual order 2-1-3; ties can put several players on one rank, so show the first three rows.
  const top = rows.slice(0, 3);
  const order = top.length === 3 ? [top[1], top[0], top[2]] : top;
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: GAP.sm, paddingTop: GAP.sm }}>
      {order.map((r, i) => {
        const place = Math.min(r.rank, 3) - 1;
        const tall = r.rank === 1 ? 124 : r.rank === 2 ? 106 : 94;
        const first = r.rank === 1;
        return (
          <View key={r.player_id} style={{ flex: 1, alignItems: "center", gap: 6 }}>
            {first ? (
              <Bob>
                <Icon name="ranking" size={26} color={C.gold} />
              </Bob>
            ) : null}
            <Avatar name={r.display_name} size={first ? 54 : 44} ring={MEDAL[place]} />
            <Text numberOfLines={1} style={{ fontWeight: "800", color: "#FFFFFF", fontSize: 14 }}>
              {r.display_name}
            </Text>
            <GrowBar height={tall} delay={i * 120} style={{ width: "100%", borderTopLeftRadius: R.md, borderTopRightRadius: R.md }}>
              <LinearGradient
                colors={BAR[place]}
                style={{ flex: 1, alignItems: "center", justifyContent: "flex-start", paddingTop: 8, gap: 0 }}>
                <Text style={{ fontSize: 30, fontFamily: F.displayItalic, color: C.navy, lineHeight: 32 }}>{r.rank}</Text>
                <Text style={{ fontSize: 20, fontFamily: F.display, color: C.navy, fontVariant: ["tabular-nums"] }}>{pts(r.points)}</Text>
                <Text style={{ fontSize: 11, fontWeight: "700", color: C.navy, opacity: 0.7 }}>
                  {r.matches} {r.matches === 1 ? "match" : "matches"}
                </Text>
              </LinearGradient>
            </GrowBar>
          </View>
        );
      })}
    </View>
  );
}

/** Vertical bars of team points per match, newest on the right. */
export function TrendBars({ values }: { values: { key: string; value: number }[] }) {
  const max = Math.max(1, ...values.map((v) => Math.abs(v.value)));
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", height: 80, gap: 5 }}>
      {values.map((v, i) => (
        <GrowBar
          key={v.key}
          height={Math.max(4, (Math.abs(v.value) / max) * 80)}
          delay={i * 40}
          style={{ flex: 1, maxWidth: 30, borderRadius: 6, backgroundColor: v.value >= 0 ? C.primary : C.minus }}
        />
      ))}
    </View>
  );
}
