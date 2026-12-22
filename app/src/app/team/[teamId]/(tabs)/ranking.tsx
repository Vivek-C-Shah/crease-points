// Ranking: every player in the team, ranked for a period. Opens on the current month.
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { Appear, Bob } from "@/components/cricket";
import { Icon } from "@/components/icon";
import { C, F, GAP } from "@/components/theme";
import { Avatar, Button, Card, Chip, Divider, Empty, ErrorBox, Field, Hero, Label, ListItem, Loading, Muted, Points, Row, Screen } from "@/components/ui";
import { api, type DashboardQuery } from "@/lib/api";
import { isIsoDate, monthBounds, monthLabel, monthOf, prevMonth, pts, rangeLabel } from "@/lib/format";
import { keys, useTeam } from "@/lib/queries";
import { RANK_BY, rankBoard, type RankBy } from "@/lib/ranking";

type Period = { kind: "all" } | { kind: "month"; month: string } | { kind: "range"; from: string; to: string };

const BY_COLOR: Record<RankBy, string> = {
  total: C.navy,
  batting: "#B0461A",
  bowling: C.sky,
  fielding: C.primary,
  avg: C.cat.other,
};
const PLACE = [C.gold, C.silver, C.bronze];

export default function RankingScreen() {
  const router = useRouter();
  const { teamId } = useTeam();
  const thisMonth = monthOf();
  const lastMonth = prevMonth(thisMonth);
  const [period, setPeriod] = useState<Period>({ kind: "month", month: thisMonth });
  const [by, setBy] = useState<RankBy>("total");
  const [showRange, setShowRange] = useState(false);
  const [from, setFrom] = useState(monthBounds(thisMonth).from);
  const [to, setTo] = useState(monthBounds(thisMonth).to);

  const q: DashboardQuery =
    period.kind === "month"
      ? { month: period.month }
      : period.kind === "range"
        ? { from_date: period.from, to_date: period.to }
        : {};
  const dash = useQuery({ queryKey: keys.dashboard(teamId, q), queryFn: () => api.dashboard(teamId, q), placeholderData: (p) => p });

  const olderMonths = (dash.data?.months ?? []).filter((m) => m !== thisMonth && m !== lastMonth);
  const pick = (p: Period) => { setPeriod(p); setShowRange(false); };
  const label =
    period.kind === "month"
      ? rangeLabel(monthBounds(period.month).from, monthBounds(period.month).to)
      : period.kind === "range"
        ? rangeLabel(period.from, period.to)
        : "All published matches";
  const rangeOk = isIsoDate(from) && isIsoDate(to) && from <= to;
  const rows = dash.data ? rankBoard(dash.data.leaderboard, by) : [];
  const leader = rows[0];
  const accent = BY_COLOR[by];

  return (
    <Screen refreshing={dash.isRefetching} onRefresh={dash.refetch}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: GAP.sm }} style={{ marginHorizontal: -GAP.lg }}>
        <View style={{ width: GAP.sm }} />
        <Chip label="This month" on={period.kind === "month" && period.month === thisMonth} onPress={() => pick({ kind: "month", month: thisMonth })} />
        <Chip label="Last month" on={period.kind === "month" && period.month === lastMonth} onPress={() => pick({ kind: "month", month: lastMonth })} />
        {olderMonths.map((m) => (
          <Chip key={m} label={monthLabel(m)} on={period.kind === "month" && period.month === m} onPress={() => pick({ kind: "month", month: m })} />
        ))}
        <Chip label="All time" on={period.kind === "all"} onPress={() => pick({ kind: "all" })} />
        <Chip label="Pick dates" on={period.kind === "range" || showRange} onPress={() => setShowRange((v) => !v)} />
        <View style={{ width: GAP.sm }} />
      </ScrollView>

      {showRange ? (
        <Appear>
          <Card style={{ gap: GAP.sm }}>
            <Row>
              <View style={{ flex: 1 }}>
                <Field label="From" value={from} onChangeText={setFrom} placeholder="2026-12-01" autoCapitalize="none" />
              </View>
              <View style={{ flex: 1 }}>
                <Field label="To" value={to} onChangeText={setTo} placeholder="2026-12-31" autoCapitalize="none" />
              </View>
            </Row>
            <Button small title="Apply" disabled={!rangeOk} onPress={() => pick({ kind: "range", from, to })} />
          </Card>
        </Appear>
      ) : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: GAP.sm }} style={{ marginHorizontal: -GAP.lg }}>
        <View style={{ width: GAP.sm }} />
        {RANK_BY.map((o) => (
          <Chip key={o.key} label={o.label} on={by === o.key} color={BY_COLOR[o.key]} onPress={() => setBy(o.key)} />
        ))}
        <View style={{ width: GAP.sm }} />
      </ScrollView>

      <Row style={{ justifyContent: "space-between", paddingHorizontal: GAP.xs }}>
        <Row style={{ gap: 6 }}>
          <Icon name="calendar" size={16} color={C.muted} />
          <Text style={{ color: C.ink, fontWeight: "700", fontSize: 15 }}>{label}</Text>
        </Row>
        {dash.data ? <Muted>{dash.data.summary.matches} {dash.data.summary.matches === 1 ? "match" : "matches"}</Muted> : null}
      </Row>

      {dash.isPending ? (
        <Loading label="Counting the runs…" />
      ) : dash.error ? (
        <ErrorBox error={dash.error} onRetry={dash.refetch} />
      ) : !rows.length || !leader ? (
        <Empty title="No points in this period" body="Only published matches count. Try another month or All time." />
      ) : (
        <>
          <Appear>
            <Hero style={{ flexDirection: "row", alignItems: "center", gap: GAP.md }}>
              <View style={{ alignItems: "center", gap: 4 }}>
                <Bob>
                  <Icon name="ranking" size={22} color={C.gold} />
                </Bob>
                <Avatar name={leader.display_name} size={60} ring={C.gold} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Label style={{ color: C.navySoft }}>{by === "total" ? "Leading the table" : `Top in ${RANK_BY.find((o) => o.key === by)?.label.toLowerCase()}`}</Label>
                <Text style={{ color: "#FFFFFF", fontFamily: F.display, fontSize: 28, lineHeight: 30 }} numberOfLines={1}>
                  {leader.display_name}
                </Text>
                <Text style={{ color: C.navySoft }}>
                  {leader.matches} {leader.matches === 1 ? "match" : "matches"}
                </Text>
              </View>
              <Text style={{ color: C.gold, fontFamily: F.display, fontSize: 44, fontVariant: ["tabular-nums"] }}>{pts(leader.score)}</Text>
            </Hero>
          </Appear>

          <Card style={{ padding: 0, overflow: "hidden" }}>
            {rows.map((r, i) => {
              const c = r.by_category;
              const podium = r.place <= 3;
              return (
                <Appear key={r.player_id} i={i}>
                  {i > 0 ? <Divider /> : null}
                  <ListItem
                    left={
                      <Row style={{ gap: GAP.sm }}>
                        <View
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: 14,
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: podium ? PLACE[r.place - 1] : "#F1EADC",
                          }}>
                          <Text style={{ fontFamily: F.display, fontSize: 16, color: podium ? C.navy : C.muted }}>{r.place}</Text>
                        </View>
                        <Avatar name={r.display_name} size={38} />
                      </Row>
                    }
                    title={r.display_name}
                    subtitle={`Bat ${pts(c.batting ?? 0)} · Bowl ${pts(c.bowling ?? 0)} · Field ${pts(c.fielding ?? 0)}`}
                    right={<Points value={r.score} signed={by !== "total" && by !== "avg"} size={17} color={r.score < 0 ? C.minus : accent} />}
                    onPress={() => router.push(`/team/${teamId}/player/${r.player_id}`)}
                  />
                </Appear>
              );
            })}
          </Card>
        </>
      )}
    </Screen>
  );
}
