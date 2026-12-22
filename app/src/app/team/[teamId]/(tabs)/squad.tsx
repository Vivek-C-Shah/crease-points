import { useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { Appear } from "@/components/cricket";
import { C, F, GAP } from "@/components/theme";
import { Avatar, Badge, Button, Card, Divider, ErrorBox, Field, ListItem, Loading, Muted, Notice, Row, Screen, Section } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction } from "@/lib/mutate";
import { keys, usePlayers, useTeam } from "@/lib/queries";

export default function SquadScreen() {
  const router = useRouter();
  const { teamId, isAdmin, data: team } = useTeam();
  const players = usePlayers(teamId);
  const [name, setName] = useState("");
  const add = useAction((n: string) => api.addPlayer(teamId, n), {
    invalidate: [keys.players(teamId)],
    onSuccess: () => setName(""),
  });

  const sorted = [...(players.data ?? [])].sort(
    (a, b) => Number(!!b.user_id) - Number(!!a.user_id) || a.display_name.localeCompare(b.display_name),
  );
  const onApp = sorted.filter((p) => p.user_id).length;
  const unclaimed = sorted.length - onApp;

  return (
    <Screen refreshing={players.isRefetching} onRefresh={players.refetch}>
      {isAdmin ? <Button icon="invite" kind="navy" title="Invite teammates" onPress={() => router.push(`/team/${teamId}/invite`)} /> : null}

      {players.data ? (
        <Row style={{ gap: GAP.sm }}>
          <Stat value={sorted.length} label="Players" color={C.navy} />
          <Stat value={onApp} label="On the app" color={C.primary} />
          <Stat value={unclaimed} label="Not joined" color={C.red} />
        </Row>
      ) : null}

      {unclaimed > 0 ? (
        <Notice tone="good">Players without the app come from scorecards. If one of them is you, open it and tap “This is me”.</Notice>
      ) : null}

      {players.isPending ? (
        <Loading label="Calling the squad…" />
      ) : players.error ? (
        <ErrorBox error={players.error} onRetry={players.refetch} />
      ) : (
        <Card style={{ padding: 0, overflow: "hidden" }}>
          {sorted.map((p, i) => (
            <Appear key={p.id} i={i}>
              {i > 0 ? <Divider /> : null}
              <ListItem
                left={<Avatar name={p.display_name} size={40} ring={p.id === team?.my_player_id ? C.gold : undefined} />}
                title={p.display_name}
                subtitle={p.aliases.length ? `Also: ${p.aliases.join(", ")}` : null}
                right={
                  <Row style={{ gap: 6 }}>
                    {p.id === team?.my_player_id ? <Badge text="You" tone="good" /> : null}
                    {p.role === "admin" ? <Badge text="Admin" tone="info" /> : null}
                    {!p.user_id ? <Badge text="Not on app" /> : null}
                  </Row>
                }
                onPress={() => router.push(`/team/${teamId}/player/${p.id}`)}
              />
            </Appear>
          ))}
        </Card>
      )}

      {isAdmin ? (
        <>
          <Section title="Add a player" color={C.primary} />
          <Card style={{ gap: GAP.sm }}>
            <Field
              label="Name"
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
              placeholder="Name as on CricHeroes"
              hint="For teammates who aren't on the app yet. Scorecards also add players automatically."
            />
            <Button small icon="add" kind="secondary" title="Add player" onPress={() => add.mutate(name.trim())} loading={add.isPending} disabled={!name.trim()} />
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

function Stat({ value, label, color }: { value: number; label: string; color: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: color, borderRadius: 18, paddingVertical: GAP.md, alignItems: "center" }}>
      <Text style={{ color: "#FFFFFF", fontFamily: F.display, fontSize: 30, lineHeight: 32 }}>{value}</Text>
      <Muted style={{ color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "700" }}>{label}</Muted>
    </View>
  );
}
