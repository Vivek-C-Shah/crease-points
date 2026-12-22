import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, Switch, Text, View } from "react-native";

import { CategoryBar, CategoryLegend, Podium, TrendBars } from "@/components/charts";
import { Appear, Tap } from "@/components/cricket";
import { Icon, type IconName } from "@/components/icon";
import { C, F, GAP, R, SWATCH } from "@/components/theme";
import { Avatar, Button, Card, Chip, Divider, Empty, ErrorBox, Field, Hero, Label, ListItem, Loading, Muted, Points, Row, Screen, Section, Txt } from "@/components/ui";
import { api, type DashboardQuery } from "@/lib/api";
import { day, isIsoDate, monthLabel, pts } from "@/lib/format";
import { keys, useTeam } from "@/lib/queries";

type Period = { kind: "all" } | { kind: "month"; month: string } | { kind: "range"; from: string; to: string };

// Colour says what kind of highlight it is: batting orange, bowling blue, fielding green, penalties red.
const HIGHLIGHT: Record<string, { color: string; icon: IconName }> = {
  runs: { color: "#B0461A", icon: "bolt" },
  sixes: { color: "#C2410C", icon: "flame" },
  wickets: { color: "#1F6FD1", icon: "matches" },
  maidens: { color: "#13235B", icon: "check" },
  catches: { color: "#0B7A4B", icon: "star" },
  brilliant: { color: "#0E7C86", icon: "star" },
  dropped: { color: "#D62839", icon: "flame" },
  misfields: { color: "#B5307A", icon: "flame" },
  penalty_points: { color: "#8F1D2C", icon: "chart" },
  best_single_match: { color: "#7A4FD6", icon: "ranking" },
};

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
  const openPlayer = (id: string) => router.push(`/team/${teamId}/player/${id}`);

  return (
    <Screen refreshing={dash.isRefetching} onRefresh={dash.refetch}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: GAP.sm }} style={{ marginHorizontal: -GAP.lg }}>
        <View style={{ width: GAP.sm }} />
        <Chip label="All time" on={period.kind === "all"} onPress={() => { setPeriod({ kind: "all" }); setShowRange(false); }} />
        {(dash.data?.months ?? []).map((m) => (
          <Chip
            key={m}
            label={monthLabel(m)}
            on={period.kind === "month" && period.month === m}
            onPress={() => { setPeriod({ kind: "month", month: m }); setShowRange(false); }}
          />
        ))}
        <Chip label="Pick dates" on={period.kind === "range" || showRange} onPress={() => setShowRange((v) => !v)} />
        <View style={{ width: GAP.sm }} />
      </ScrollView>

      {showRange ? (
        <Appear>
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
        </Appear>
      ) : null}

      {isAdmin ? (
        <Row style={{ justifyContent: "space-between", paddingHorizontal: GAP.xs }}>
          <Muted>Include draft matches</Muted>
          <Switch value={drafts} onValueChange={setDrafts} trackColor={{ true: C.primary }} />
        </Row>
      ) : null}

      {dash.isPending ? (
        <Loading label="Rolling the scoreboard…" />
      ) : dash.error ? (
        <ErrorBox error={dash.error} onRetry={dash.refetch} />
      ) : dash.data.summary.matches === 0 ? (
        <Empty
          title="No points yet"
          body={period.kind === "all" ? "Points show here once a match is published." : "No published matches in this period."}
          action={isAdmin ? <Button small icon="matches" title="Go to matches" onPress={() => router.push(`/team/${teamId}/matches`)} /> : undefined}
        />
      ) : (
        <>
          <Appear i={0}>
            <Hero>
              <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                <View>
                  <Label style={{ color: C.navySoft }}>Team points</Label>
                  <Text style={{ fontFamily: F.display, fontSize: 56, color: "#FFFFFF", lineHeight: 60, fontVariant: ["tabular-nums"] }}>
                    {pts(dash.data.summary.total_points ?? 0)}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end", gap: 6 }}>
                  <HeroPill icon="matches" text={`${dash.data.summary.matches} ${dash.data.summary.matches === 1 ? "match" : "matches"}`} />
                  <HeroPill icon="chart" text={`${pts(dash.data.summary.avg_team_points_per_match ?? 0)} per match`} />
                </View>
              </Row>
              <Row style={{ gap: GAP.lg }}>
                <Text style={{ color: C.navySoft, fontSize: 14 }}>
                  Bonus <Text style={{ color: "#7CF0B0", fontWeight: "800" }}>{pts(dash.data.summary.bonus_points ?? 0, true)}</Text>
                </Text>
                <Text style={{ color: C.navySoft, fontSize: 14 }}>
                  Penalties <Text style={{ color: "#FF9AA5", fontWeight: "800" }}>{pts(dash.data.summary.penalty_points ?? 0)}</Text>
                </Text>
              </Row>
              <CategoryBar values={dash.data.by_category} height={12} track="rgba(255,255,255,0.15)" />
              <CategoryLegend values={dash.data.by_category} light />
            </Hero>
          </Appear>

          <Appear i={1}>
            <Hero style={{ paddingBottom: 0 }}>
              <Label style={{ color: C.navySoft }}>Top of the table</Label>
              <Podium rows={dash.data.top3} />
            </Hero>
          </Appear>

          <Section title="Leaderboard" color={C.gold} />
          <Card style={{ padding: 0, overflow: "hidden" }}>
            {dash.data.leaderboard.map((r, i) => (
              <Appear key={r.player_id} i={i}>
                {i > 0 ? <Divider /> : null}
                <ListItem
                  left={
                    <Row style={{ gap: GAP.sm }}>
                      <Text style={{ width: 22, textAlign: "center", fontFamily: F.displayItalic, fontSize: 20, color: r.rank <= 3 ? C.red : C.faint }}>{r.rank}</Text>
                      <Avatar name={r.display_name} size={38} />
                    </Row>
                  }
                  title={r.display_name}
                  subtitle={`${r.matches} ${r.matches === 1 ? "match" : "matches"} · avg ${pts(r.avg)}`}
                  right={<Points value={r.points} signed={false} size={17} color={C.ink} />}
                  onPress={() => openPlayer(r.player_id)}
                />
                <View style={{ paddingLeft: 92, paddingRight: GAP.lg, paddingBottom: GAP.md, marginTop: -6 }}>
                  <CategoryBar values={r.by_category} height={6} />
                </View>
              </Appear>
            ))}
          </Card>

          {Object.keys(dash.data.highlights).length ? (
            <>
              <Section title="Highlights" color={C.sky} />
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP.sm }}>
                {Object.entries(dash.data.highlights).map(([k, h], i) => (
                  <Appear key={k} i={i} style={{ width: "48.5%" }}>
                    <Tap
                      disabled={h.players.length !== 1}
                      onPress={() => h.players[0] && openPlayer(h.players[0].player_id)}
                      style={{ backgroundColor: (HIGHLIGHT[k] ?? { color: SWATCH[i % SWATCH.length] }).color, borderRadius: R.lg, padding: GAP.md, gap: 6, minHeight: 118 }}>
                      <Icon name={HIGHLIGHT[k]?.icon ?? "star"} size={22} color="#FFFFFF" />
                      <Text style={{ color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.6 }}>{h.label}</Text>
                      <Text style={{ color: "#FFFFFF", fontFamily: F.display, fontSize: 28, lineHeight: 30 }}>{pts(h.value)}</Text>
                      <Text style={{ color: "#FFFFFF", fontWeight: "700" }} numberOfLines={2}>
                        {h.players.map((p) => p.display_name).join(", ")}
                      </Text>
                    </Tap>
                  </Appear>
                ))}
              </View>
            </>
          ) : null}

          {dash.data.matches.length ? (
            <>
              <Section title="Match by match" color={C.primary} />
              <Card style={{ gap: GAP.md }}>
                <TrendBars values={dash.data.matches.map((m) => ({ key: m.match_id, value: m.team_points }))} />
                {[...dash.data.matches].reverse().map((m) => (
                  <Tap key={m.match_id} onPress={() => router.push(`/team/${teamId}/match/${m.match_id}`)} style={{ flexDirection: "row", alignItems: "center", gap: GAP.md }}>
                    <View style={{ width: 4, alignSelf: "stretch", borderRadius: 2, backgroundColor: m.team_points >= 0 ? C.primary : C.minus }} />
                    <View style={{ flex: 1 }}>
                      <Txt style={{ fontWeight: "700" }} numberOfLines={1}>
                        {m.opponent ? `vs ${m.opponent}` : "Match"} · {day(m.date)}
                      </Txt>
                      {m.mvp ? <Muted>Player of the match: {m.mvp.display_name} ({pts(m.mvp.points)})</Muted> : null}
                    </View>
                    <Points value={m.team_points} signed={false} />
                  </Tap>
                ))}
              </Card>
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}

function HeroPill({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(255,255,255,0.14)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
      <Icon name={icon} size={14} color={C.gold} />
      <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 13 }}>{text}</Text>
    </View>
  );
}
