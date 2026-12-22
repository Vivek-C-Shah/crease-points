import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";

import { C, GAP } from "@/components/theme";
import { Badge, Button, Card, Divider, Empty, ErrorBox, H1, H2, Loading, Muted, Notice, Points, Row, Screen, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { day, matchTitle, pts } from "@/lib/format";
import { useAction } from "@/lib/mutate";
import { keys, useMatch, useTeam } from "@/lib/queries";
import type { PlayerPoints } from "@/lib/schemas";

export default function MatchScreen() {
  const { matchId } = useLocalSearchParams<{ matchId: string }>();
  const router = useRouter();
  const { teamId, isAdmin, data: team } = useTeam();
  const q = useMatch(matchId);
  const invalidate = [keys.match(matchId), keys.matches(teamId), ["team", teamId, "dashboard"], keys.fieldSheet(matchId)];
  const publish = useAction(() => api.publish(matchId), { invalidate });
  const reopen = useAction(() => api.reopen(matchId), { invalidate });
  const rescore = useAction(() => api.rescore(matchId, true), { invalidate });

  if (q.isPending) return <Loading />;
  if (q.error) {
    return (
      <Screen>
        <ErrorBox error={q.error} onRetry={q.refetch} />
      </Screen>
    );
  }
  const { match: m, players, events } = q.data;
  const draft = m.status === "draft";
  const base = `/team/${teamId}/match/${matchId}`;
  const manualCount = events.reduce((a, e) => a + e.count, 0);

  const confirmPublish = () =>
    Alert.alert("Publish match?", "Points go on the leaderboard and lock with the current rules.", [
      { text: "Cancel", style: "cancel" },
      { text: "Publish", onPress: () => publish.mutate(undefined) },
    ]);
  const confirmReopen = () =>
    Alert.alert("Reopen match?", "It goes back to draft and is rescored with the current rules.", [
      { text: "Cancel", style: "cancel" },
      { text: "Reopen", onPress: () => reopen.mutate(undefined) },
    ]);
  const confirmRescore = () =>
    Alert.alert("Rescore with current rules?", "This published match keeps its points but recalculates them with today's rules.", [
      { text: "Cancel", style: "cancel" },
      { text: "Rescore", onPress: () => rescore.mutate(undefined) },
    ]);

  return (
    <>
      <Stack.Screen
        options={{
          title: matchTitle(m),
          headerRight: isAdmin ? () => <Button small kind="ghost" title="Edit" onPress={() => router.push(`${base}/edit`)} /> : undefined,
        }}
      />
      <Screen refreshing={q.isRefetching} onRefresh={q.refetch}>
        <View style={{ gap: GAP.xs }}>
          <Row>
            <H1 style={{ flex: 1 }}>{matchTitle(m)}</H1>
            {draft ? <Badge text="Draft" tone="warn" /> : <Badge text="Published" tone="good" />}
          </Row>
          <Muted>{[day(m.played_at), m.season].filter(Boolean).join(" · ")}</Muted>
        </View>

        {isAdmin && draft ? (
          <Card style={{ gap: GAP.sm }}>
            {m.source_url ? (
              <Button title={m.fetched_at ? "Refresh scorecard" : "Fetch scorecard"} onPress={() => router.push(`${base}/refresh`)} />
            ) : (
              <Button title="Add CricHeroes link" onPress={() => router.push(`${base}/edit`)} />
            )}
            <Row>
              <Button style={{ flex: 1 }} kind="secondary" title={`Field sheet${manualCount ? ` (${manualCount})` : ""}`} onPress={() => router.push(`${base}/field-sheet`)} />
              <Button style={{ flex: 1 }} kind="secondary" title="Type scorecard" onPress={() => router.push(`${base}/manual`)} />
            </Row>
            <Button kind="secondary" title="Publish" onPress={confirmPublish} loading={publish.isPending} disabled={!players.length} />
          </Card>
        ) : null}

        {isAdmin && !draft ? (
          <Row>
            <Button style={{ flex: 1 }} kind="secondary" title="Reopen" onPress={confirmReopen} loading={reopen.isPending} />
            <Button style={{ flex: 1 }} kind="secondary" title="Rescore" onPress={confirmRescore} loading={rescore.isPending} />
          </Row>
        ) : null}

        {players.length ? (
          <Button kind="secondary" title="WhatsApp summary" onPress={() => router.push(`${base}/summary`)} />
        ) : null}

        {m.ingest_warnings.length ? (
          <Notice>
            <Text style={{ color: C.warn, fontWeight: "700" }}>Check these from the last refresh</Text>
            {m.ingest_warnings.map((w, i) => (
              <Text key={i} style={{ color: C.warn }}>
                • {w}
              </Text>
            ))}
          </Notice>
        ) : null}

        {players.length === 0 ? (
          <Empty
            title="No scorecard yet"
            body={isAdmin ? "Fetch the scorecard from CricHeroes, or type it in." : "Points show here after an admin adds the scorecard."}
          />
        ) : (
          <>
            <H2>Points</H2>
            {players.map((p) => (
              <PlayerCard
                key={p.player_id}
                p={p}
                me={p.player_id === team?.my_player_id}
                onCorrect={isAdmin && draft ? () => router.push(`${base}/stats/${p.player_id}`) : undefined}
                onOpen={() => router.push(`/team/${teamId}/player/${p.player_id}`)}
              />
            ))}
          </>
        )}
      </Screen>
    </>
  );
}

function statLine(s: Record<string, unknown>): string {
  const n = (k: string) => Number(s[k] ?? 0);
  const parts: string[] = [];
  if (s.batted || n("balls_faced") > 0 || n("runs") > 0) {
    parts.push(`${n("runs")} (${n("balls_faced")})${n("sixes") ? `, ${n("sixes")}x6` : ""}`);
  }
  if (n("balls_bowled") > 0) {
    const b = n("balls_bowled");
    const overs = `${Math.floor(b / 6)}${b % 6 ? `.${b % 6}` : ""}`;
    parts.push(`${n("wickets")}/${n("runs_conceded")} in ${overs}`);
  }
  const f = n("catches") + n("stumpings") + n("run_outs") + n("joint_run_outs");
  if (f) parts.push(`${f} dismissal${f > 1 ? "s" : ""} in the field`);
  return parts.join(" · ") || "Did not bat or bowl";
}

function PlayerCard({ p, me, onCorrect, onOpen }: { p: PlayerPoints; me: boolean; onCorrect?: () => void; onOpen: () => void }) {
  const [open, setOpen] = useState(me);
  const edited = Object.keys(p.overrides).length > 0;
  return (
    <Card style={[{ padding: 0, overflow: "hidden" }, me && { borderColor: C.primary, borderWidth: 1 }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((v) => !v)}
        style={{ padding: GAP.lg, gap: 2 }}>
        <Row>
          <Txt style={{ flex: 1, fontWeight: "700", fontSize: 16 }} numberOfLines={1}>
            {p.display_name}
            {me ? "  (you)" : ""}
          </Txt>
          <Points value={p.total} signed={false} size={18} />
        </Row>
        <Muted>
          {statLine(p.stats)}
          {edited ? " · corrected" : ""}
        </Muted>
      </Pressable>
      {open ? (
        <View style={{ paddingHorizontal: GAP.lg, paddingBottom: GAP.lg, gap: GAP.sm }}>
          <Divider />
          {p.rows.length === 0 ? <Muted>No points this match.</Muted> : null}
          {p.rows.map((r, i) => (
            <Row key={`${r.rule_id}-${i}`} style={{ justifyContent: "space-between" }}>
              <View style={{ flex: 1 }}>
                <Txt>{r.label}</Txt>
                <Muted style={{ fontSize: 12 }}>
                  {r.units !== 1 ? `${pts(r.units)} × · ` : ""}
                  {r.source === "manual" ? "tagged by admin" : r.category}
                </Muted>
              </View>
              <Points value={r.points} />
            </Row>
          ))}
          <Row>
            <Button small kind="ghost" title="Player history" onPress={onOpen} />
            {onCorrect ? <Button small kind="ghost" title="Correct stats" onPress={onCorrect} /> : null}
          </Row>
        </View>
      ) : null}
    </Card>
  );
}
