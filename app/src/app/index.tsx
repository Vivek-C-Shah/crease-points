import { Redirect, Stack, useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { Appear, Tap } from "@/components/cricket";
import { Icon } from "@/components/icon";
import { C, F, GAP, R } from "@/components/theme";
import { Avatar, Badge, Button, Card, Empty, ErrorBox, Field, H2, Hero, Loading, Screen } from "@/components/ui";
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
          headerRight: () => (
            <Tap accessibilityRole="button" accessibilityLabel="Profile" onPress={() => router.push("/profile")} style={{ marginRight: 8 }}>
              <Avatar name={user?.name || "Me"} size={34} />
            </Tap>
          ),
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
            {teams.data.map((t, i) => (
              <Appear key={t.id} i={i}>
                <Tap
                  accessibilityRole="button"
                  onPress={() => router.push(`/team/${t.id}`)}
                  style={{ borderRadius: R.lg, overflow: "hidden" }}>
                  <Hero style={{ flexDirection: "row", alignItems: "center", gap: GAP.md }}>
                    <Avatar name={t.name} size={52} ring="rgba(255,255,255,0.35)" />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: "#FFFFFF", fontFamily: F.display, fontSize: 26, lineHeight: 28 }} numberOfLines={1}>
                        {t.name}
                      </Text>
                      {t.cricheroes_team_name ? (
                        <Text style={{ color: C.navySoft }} numberOfLines={1}>
                          CricHeroes: {t.cricheroes_team_name}
                        </Text>
                      ) : null}
                    </View>
                    {t.my_role === "admin" ? <Badge text="Admin" tone="warn" /> : null}
                    <Icon name="chevron" size={20} color="#FFFFFF" />
                  </Hero>
                </Tap>
              </Appear>
            ))}
            <Button kind="secondary" icon="add" title="Create another team" onPress={() => router.push("/teams/new")} />
          </>
        )}
      </Screen>
    </>
  );
}
