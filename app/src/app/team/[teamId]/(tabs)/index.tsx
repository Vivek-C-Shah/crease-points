import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, Switch, Text, View } from "react-native";

import { CategoryBar, CategoryLegend, Podium, TrendBars } from "@/components/charts";
import { C, GAP } from "@/components/theme";
import { Button, Card, Chip, Divider, Empty, ErrorBox, Field, H2, Label, ListItem, Loading, Muted, Points, Row, Screen, Txt } from "@/components/ui";
import { api, type DashboardQuery } from "@/lib/api";
import { day, isIsoDate, monthLabel, pts } from "@/lib/format";
import { keys, useTeam } from "@/lib/queries";

type Period = { kind: "all" } | { kind: "month"; month: string } | { kind: "range"; from: string; to: string };

export default function DashboardScreen() {
  const router = useRouter();
  const { teamId, isAdmin } = useTeam();
  const [period, setPeriod] = useState<Period>({ kind: "all" });
  const [drafts, setDrafts] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [showRange, setShowRange] = useState(false);

  const q: DashboardQuery = {
    include_drafts: drafts || undefined,
    ...(period.kind === "month" ? { month: period.month } : {}),
    ...(period.kind === "range" ? { from_date: period.from, to_date: period.to } : {}),
  };
  const dash = useQuery({ queryKey: keys.dashboard(teamId, q), queryFn: () => api.dashboard(teamId, q), placeholderData: (p) => p });

  const rangeOk = isIsoDate(from) && isIsoDate(to) && from <= to;

  return (
    <Screen refreshing={dash.isRefetching} onRefresh={dash.refetch}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: GAP.sm }}>
        <Chip label="All time" on={period.kind === "all"} onPress={() => { setPeriod({ kind: "all" }); setShowRange(false); }} />
        {(dash.data?.months ?? []).map((m) => (
          <Chip
            key={m}
            label={monthLabel(m)}
            on={period.kind === "month" && period.month === m}
            onPress={() => { setPeriod({ kind: "month", month: m }); setShowRange(false); }}
          />
        ))}
        <Chip label="Dates…" on={period.kind === "range" || showRange} onPress={() => setShowRange((v) => !v)} />
      </ScrollView>

      {showRange ? (
        <Card style={{ gap: GAP.sm }}>
          <Row>
            <View style={{ flex: 1 }}>
              <Field label="From" value={from} onChangeText={setFrom} placeholder="2026-11-01" autoCapitalize="none" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="To" value={to} onChangeText={setTo} placeholder="2026-11-30" autoCapitalize="none" />
            </View>
          </Row>
          <Button small title="Apply" disabled={!rangeOk} onPress={() => setPeriod({ kind: "range", from, to })} />
        </Card>
      ) : null}

      {isAdmin ? (
        <Row style={{ justifyContent: "space-between" }}>
          <Muted>Include draft matches</Muted>
          <Switch value={drafts} onValueChange={setDrafts} trackColor={{ true: C.primary }} />
        </Row>
      ) : null}

      {dash.isPending ? (
        <Loading />
      ) : dash.error ? (
        <ErrorBox error={dash.error} onRetry={dash.refetch} />
      ) : dash.data.summary.matches === 0 ? (
        <Empty
          title="No points yet"
          body={period.kind === "all" ? "Points show here once a match is published." : "No published matches in this period."}
          action={isAdmin ? <Button small title="Go to matches" onPress={() => router.push(`/team/${teamId}/matches`)} /> : undefined}
        />
      ) : (
        <>
          <Card style={{ gap: GAP.lg }}>
            <Podium rows={dash.data.top3} />
          </Card>

          <Card style={{ gap: GAP.md }}>
            <Row style={{ justifyContent: "space-between" }}>
              <Stat label="Matches" value={String(dash.data.summary.matches)} />
              <Stat label="Team points" value={pts(dash.data.summary.total_points ?? 0)} />
              <Stat label="Per match" value={pts(dash.data.summary.avg_team_points_per_match ?? 0)} />
            </Row>
            <Row style={{ justifyContent: "space-between" }}>
              <Muted>
                Bonus <Text style={{ color: C.plus, fontWeight: "700" }}>{pts(dash.data.summary.bonus_points ?? 0, true)}</Text>
              </Muted>
              <Muted>
                Penalties <Text style={{ color: C.minus, fontWeight: "700" }}>{pts(dash.data.summary.penalty_points ?? 0)}</Text>
              </Muted>
            </Row>
            <CategoryBar values={dash.data.by_category} height={12} />
            <CategoryLegend values={dash.data.by_category} />
          </Card>

          <H2>Leaderboard</H2>
          <Card style={{ padding: 0, overflow: "hidden" }}>
            {dash.data.leaderboard.map((r, i) => (
              <View key={r.player_id}>
                {i > 0 ? <Divider /> : null}
                <ListItem
                  title={`${r.rank}. ${r.display_name}`}
                  subtitle={`${r.matches} ${r.matches === 1 ? "match" : "matches"} · avg ${pts(r.avg)} · ${pts(r.bonus, true)} / ${pts(r.penalties)}`}
                  right={<Points value={r.points} signed={false} size={17} />}
                  onPress={() => router.push(`/team/${teamId}/player/${r.player_id}`)}
                />
                <View style={{ paddingHorizontal: GAP.lg, paddingBottom: GAP.md, marginTop: -4 }}>
                  <CategoryBar values={r.by_category} height={6} />
                </View>
              </View>
            ))}
          </Card>

          {Object.keys(dash.data.highlights).length ? (
            <>
              <H2>Highlights</H2>
              <Card style={{ gap: GAP.md }}>
                {Object.entries(dash.data.highlights).map(([k, h]) => (
                  <Row key={k} style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                    <View style={{ flex: 1 }}>
                      <Label>{h.label}</Label>
                      <Txt>{h.players.map((p) => p.display_name).join(", ")}</Txt>
                    </View>
                    <Text style={{ fontWeight: "800", fontSize: 18, color: C.ink }}>{pts(h.value)}</Text>
                  </Row>
                ))}
              </Card>
            </>
          ) : null}

          {dash.data.matches.length ? (
            <>
              <H2>Matches</H2>
              <Card style={{ gap: GAP.md }}>
                <TrendBars values={dash.data.matches.map((m) => ({ key: m.match_id, value: m.team_points }))} />
                {[...dash.data.matches].reverse().map((m) => (
                  <Row key={m.match_id} style={{ justifyContent: "space-between" }}>
                    <View style={{ flex: 1 }}>
                      <Txt style={{ fontWeight: "600" }} numberOfLines={1}>
                        {m.opponent ? `vs ${m.opponent}` : "Match"} · {day(m.date)}
                      </Txt>
                      {m.mvp ? <Muted>MVP {m.mvp.display_name} ({pts(m.mvp.points)})</Muted> : null}
                    </View>
                    <Points value={m.team_points} signed={false} />
                  </Row>
                ))}
              </Card>
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ alignItems: "center", flex: 1 }}>
      <Text style={{ fontSize: 22, fontWeight: "800", color: C.ink, fontVariant: ["tabular-nums"] }}>{value}</Text>
      <Muted style={{ fontSize: 12 }}>{label}</Muted>
    </View>
  );
}
