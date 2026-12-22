// Ranking: every player in the team, ranked for a period. Opens on the current month.
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { C, GAP } from "@/components/theme";
import { Button, Card, Chip, Divider, Empty, ErrorBox, Field, Label, ListItem, Loading, Muted, Points, Row, Screen } from "@/components/ui";
import { api, type DashboardQuery } from "@/lib/api";
import { isIsoDate, monthBounds, monthLabel, monthOf, prevMonth, pts, rangeLabel } from "@/lib/format";
import { keys, useTeam } from "@/lib/queries";
import { medal, RANK_BY, rankBoard, type RankBy } from "@/lib/ranking";

type Period = { kind: "all" } | { kind: "month"; month: string } | { kind: "range"; from: string; to: string };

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

  return (
    <Screen refreshing={dash.isRefetching} onRefresh={dash.refetch}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: GAP.sm }}>
        <Chip label="This month" on={period.kind === "month" && period.month === thisMonth} onPress={() => pick({ kind: "month", month: thisMonth })} />
        <Chip label="Last month" on={period.kind === "month" && period.month === lastMonth} onPress={() => pick({ kind: "month", month: lastMonth })} />
        {olderMonths.map((m) => (
          <Chip key={m} label={monthLabel(m)} on={period.kind === "month" && period.month === m} onPress={() => pick({ kind: "month", month: m })} />
        ))}
        <Chip label="All time" on={period.kind === "all"} onPress={() => pick({ kind: "all" })} />
        <Chip label="Dates…" on={period.kind === "range" || showRange} onPress={() => setShowRange((v) => !v)} />
      </ScrollView>

      {showRange ? (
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
      ) : null}

      <View style={{ gap: GAP.xs }}>
        <Label>Rank by</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: GAP.sm }}>
          {RANK_BY.map((o) => (
            <Chip key={o.key} label={o.label} on={by === o.key} onPress={() => setBy(o.key)} />
          ))}
        </ScrollView>
      </View>

      <Row style={{ justifyContent: "space-between" }}>
        <Text style={{ color: C.ink, fontWeight: "700", fontSize: 16 }}>{label}</Text>
        {dash.data ? <Muted>{dash.data.summary.matches} {dash.data.summary.matches === 1 ? "match" : "matches"}</Muted> : null}
      </Row>

      {dash.isPending ? (
        <Loading />
      ) : dash.error ? (
        <ErrorBox error={dash.error} onRetry={dash.refetch} />
      ) : !rows.length ? (
        <Empty title="No points in this period" body="Only published matches count. Try another month or All time." />
      ) : (
        <Card style={{ padding: 0, overflow: "hidden" }}>
          {rows.map((r, i) => {
            const c = r.by_category;
            return (
              <View key={r.player_id}>
                {i > 0 ? <Divider /> : null}
                <ListItem
                  title={`${medal(r.place)} ${r.display_name}`}
                  subtitle={`${r.matches} ${r.matches === 1 ? "match" : "matches"} · bat ${pts(c.batting ?? 0)} · bowl ${pts(c.bowling ?? 0)} · field ${pts(c.fielding ?? 0)}`}
                  right={<Points value={r.score} signed={by !== "total" && by !== "avg"} size={17} />}
                  onPress={() => router.push(`/team/${teamId}/player/${r.player_id}`)}
                />
              </View>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}
