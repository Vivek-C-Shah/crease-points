import { Redirect, Stack, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { GAP } from "@/components/theme";
import { Badge, Button, Card, Divider, Empty, ErrorBox, Field, H2, ListItem, Loading, Screen } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction } from "@/lib/mutate";
import { useTeams } from "@/lib/queries";

export default function Teams() {
  const router = useRouter();
  const { user, setUser, pendingInvite } = useAuth();
  const teams = useTeams();
  const [name, setName] = useState("");
  const saveName = useAction((n: string) => api.updateMe(n), { onSuccess: (u) => setUser(u) });

  if (pendingInvite) return <Redirect href={`/invite/${pendingInvite}`} />;

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => <Button small kind="ghost" title="Profile" onPress={() => router.push("/profile")} />,
        }}
      />
      <Screen refreshing={teams.isRefetching} onRefresh={teams.refetch}>
        {user && !user.name ? (
          <Card style={{ gap: GAP.sm }}>
            <H2>What should teammates call you?</H2>
            <Field label="Your name" value={name} onChangeText={setName} autoCapitalize="words" />
            <Button title="Save" onPress={() => saveName.mutate(name.trim())} loading={saveName.isPending} disabled={!name.trim()} />
          </Card>
        ) : null}

        {teams.isPending ? (
          <Loading />
        ) : teams.error ? (
          <ErrorBox error={teams.error} onRetry={teams.refetch} />
        ) : teams.data.length === 0 ? (
          <Empty
            title="No teams yet"
            body="Create your team, or open the invite link a teammate sent you on WhatsApp."
            action={<Button title="Create a team" onPress={() => router.push("/teams/new")} />}
          />
        ) : (
          <>
            <Card style={{ padding: 0, overflow: "hidden" }}>
              {teams.data.map((t, i) => (
                <View key={t.id}>
                  {i > 0 ? <Divider /> : null}
                  <ListItem
                    title={t.name}
                    subtitle={t.cricheroes_team_name ? `CricHeroes: ${t.cricheroes_team_name}` : null}
                    right={t.my_role === "admin" ? <Badge text="Admin" tone="good" /> : null}
                    onPress={() => router.push(`/team/${t.id}`)}
                  />
                </View>
              ))}
            </Card>
            <Button kind="secondary" title="Create another team" onPress={() => router.push("/teams/new")} />
          </>
        )}
      </Screen>
    </>
  );
}
