import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { GAP } from "@/components/theme";
import { Badge, Button, Card, Divider, ErrorBox, Field, ListItem, Loading, Muted, Row, Screen } from "@/components/ui";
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
  const unclaimed = sorted.filter((p) => !p.user_id).length;

  return (
    <Screen refreshing={players.isRefetching} onRefresh={players.refetch}>
      {isAdmin ? <Button title="Invite teammates" onPress={() => router.push(`/team/${teamId}/invite`)} /> : null}
      {unclaimed > 0 ? (
        <Muted>
          Players without the app come from scorecards. If one of them is you, open it and tap “This is me”.
        </Muted>
      ) : null}

      {players.isPending ? (
        <Loading />
      ) : players.error ? (
        <ErrorBox error={players.error} onRetry={players.refetch} />
      ) : (
        <Card style={{ padding: 0, overflow: "hidden" }}>
          {sorted.map((p, i) => (
            <View key={p.id}>
              {i > 0 ? <Divider /> : null}
              <ListItem
                title={p.display_name}
                subtitle={p.aliases.length ? `Also: ${p.aliases.join(", ")}` : null}
                right={
                  <Row style={{ gap: 6 }}>
                    {p.id === team?.my_player_id ? <Badge text="You" tone="good" /> : null}
                    {p.role === "admin" ? <Badge text="Admin" tone="good" /> : null}
                    {!p.user_id ? <Badge text="Not on app" /> : null}
                  </Row>
                }
                onPress={() => router.push(`/team/${teamId}/player/${p.id}`)}
              />
            </View>
          ))}
        </Card>
      )}

      {isAdmin ? (
        <Card style={{ gap: GAP.sm }}>
          <Field
            label="Add a player"
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
            placeholder="Name as on CricHeroes"
            hint="For teammates who aren't on the app yet. Scorecards also add players automatically."
          />
          <Button small kind="secondary" title="Add player" onPress={() => add.mutate(name.trim())} loading={add.isPending} disabled={!name.trim()} />
        </Card>
      ) : null}
    </Screen>
  );
}
