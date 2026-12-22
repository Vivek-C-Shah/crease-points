import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";

import { GAP } from "@/components/theme";
import { Badge, Button, Card, Chip, Divider, ErrorBox, Field, H1, H2, ListItem, Loading, Muted, Points, Row, Screen } from "@/components/ui";
import { api } from "@/lib/api";
import { day } from "@/lib/format";
import { useAction } from "@/lib/mutate";
import { keys, usePlayers, useTeam } from "@/lib/queries";

export default function PlayerScreen() {
  const { playerId } = useLocalSearchParams<{ playerId: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const { teamId, isAdmin, data: team } = useTeam();
  const history = useQuery({ queryKey: keys.history(playerId), queryFn: () => api.history(playerId) });
  const players = usePlayers(teamId);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);

  const teamKeys = [keys.players(teamId), keys.team(teamId), keys.teams, ["team", teamId, "dashboard"], keys.history(playerId)];
  const claim = useAction(() => api.claimPlayer(playerId), { invalidate: teamKeys, errorTitle: "Couldn't claim" });
  const rename = useAction(
    (v: { name: string; old: string; aliases: string[] }) =>
      api.updatePlayer(playerId, {
        display_name: v.name,
        aliases: v.aliases.includes(v.old) || v.old === v.name ? v.aliases : [...v.aliases, v.old],
      }),
    { invalidate: teamKeys, errorTitle: "Couldn't rename", onSuccess: () => setRenaming(null) },
  );
  const setRole = useAction((role: "admin" | "member") => api.updatePlayer(playerId, { role }), { invalidate: teamKeys });
  const merge = useAction((into: string) => api.mergePlayers(teamId, playerId, into), {
    errorTitle: "Couldn't merge",
    onSuccess: async (p) => {
      await Promise.all(teamKeys.map((k) => qc.invalidateQueries({ queryKey: k })));
      router.replace(`/team/${teamId}/player/${p.id}`);
    },
  });

  if (history.isPending) return <Loading />;
  if (history.error) return <Screen><ErrorBox error={history.error} onRetry={history.refetch} /></Screen>;
  const { player: p, matches, total } = history.data;
  const isMe = p.id === team?.my_player_id;
  const others = (players.data ?? []).filter((o) => o.id !== p.id);

  return (
    <>
      <Stack.Screen options={{ title: p.display_name }} />
      <Screen refreshing={history.isRefetching} onRefresh={history.refetch}>
        <View style={{ gap: GAP.xs }}>
          <H1>{p.display_name}</H1>
          <Row>
            {isMe ? <Badge text="You" tone="good" /> : null}
            {p.role === "admin" ? <Badge text="Admin" tone="good" /> : null}
            {!p.user_id ? <Badge text="Not on app" /> : null}
          </Row>
          {p.aliases.length ? <Muted>Also on scorecards as {p.aliases.join(", ")}</Muted> : null}
          {isAdmin && renaming === null ? (
            <Button small kind="ghost" title="Rename / nickname" onPress={() => setRenaming(p.display_name)} style={{ alignSelf: "flex-start" }} />
          ) : null}
        </View>

        {isAdmin && renaming !== null ? (
          <Card style={{ gap: GAP.sm }}>
            <Field label="Name in the app" value={renaming} onChangeText={setRenaming} autoCapitalize="words" hint="Used in the leaderboard and the WhatsApp summary, e.g. a nickname. Scorecards still match the old name." />
            <Row>
              <Button style={{ flex: 1 }} kind="secondary" title="Cancel" onPress={() => setRenaming(null)} />
              <Button
                style={{ flex: 1 }}
                title="Save"
                loading={rename.isPending}
                disabled={!renaming.trim()}
                onPress={() => rename.mutate({ name: renaming.trim(), old: p.display_name, aliases: p.aliases })}
              />
            </Row>
          </Card>
        ) : null}

        <Card style={{ gap: GAP.xs, alignItems: "center" }}>
          <Points value={total} signed={false} size={34} />
          <Muted>
            points from {matches.length} published {matches.length === 1 ? "match" : "matches"}
          </Muted>
        </Card>

        {!p.user_id && !isMe ? (
          <Card style={{ gap: GAP.sm }}>
            <Muted>Is this you on CricHeroes? Claiming moves your points here and keeps this name.</Muted>
            <Button
              kind="secondary"
              title="This is me"
              loading={claim.isPending}
              onPress={() =>
                Alert.alert(`Are you ${p.display_name}?`, "Your app profile joins this scorecard player.", [
                  { text: "Cancel", style: "cancel" },
                  { text: "Yes, that's me", onPress: () => claim.mutate(undefined) },
                ])
              }
            />
          </Card>
        ) : null}

        {isAdmin ? (
          <Card style={{ gap: GAP.sm }}>
            <H2>Admin</H2>
            {p.user_id ? (
              p.role === "admin" ? (
                <Button kind="secondary" title="Make member" onPress={() => setRole.mutate("member")} loading={setRole.isPending} />
              ) : (
                <Button kind="secondary" title="Make admin" onPress={() => setRole.mutate("admin")} loading={setRole.isPending} />
              )
            ) : (
              <Muted>Players can become admins once they join the app.</Muted>
            )}
            <Button kind="secondary" title={mergeOpen ? "Cancel merge" : "Merge duplicate into another player"} onPress={() => setMergeOpen((v) => !v)} />
            {mergeOpen ? (
              <>
                <Muted>Pick who {p.display_name} really is. Their stats and points move there and this name becomes an alias.</Muted>
                <Row style={{ flexWrap: "wrap" }}>
                  {others.map((o) => (
                    <Chip
                      key={o.id}
                      label={o.display_name}
                      on={false}
                      onPress={() =>
                        Alert.alert(`Merge into ${o.display_name}?`, `${p.display_name} is removed and kept as an alias.`, [
                          { text: "Cancel", style: "cancel" },
                          { text: "Merge", style: "destructive", onPress: () => merge.mutate(o.id) },
                        ])
                      }
                    />
                  ))}
                </Row>
              </>
            ) : null}
          </Card>
        ) : null}

        <H2>Matches</H2>
        {matches.length === 0 ? (
          <Muted>No published matches yet.</Muted>
        ) : (
          <Card style={{ padding: 0, overflow: "hidden" }}>
            {matches.map((m, i) => (
              <View key={m.match_id}>
                {i > 0 ? <Divider /> : null}
                <ListItem
                  title={m.opponent ? `vs ${m.opponent}` : "Match"}
                  subtitle={[day(m.played_at), m.season].filter(Boolean).join(" · ")}
                  right={<Points value={m.points} signed={false} />}
                  onPress={() => router.push(`/team/${teamId}/match/${m.match_id}`)}
                />
              </View>
            ))}
          </Card>
        )}
      </Screen>
    </>
  );
}
