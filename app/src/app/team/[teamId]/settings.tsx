import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";

import { GAP } from "@/components/theme";
import { Button, Card, ErrorBox, Field, Loading, Muted, Screen } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction } from "@/lib/mutate";
import { keys, useTeam } from "@/lib/queries";
import type { MyTeam } from "@/lib/schemas";

export default function TeamSettings() {
  const { data: team, isPending, error, refetch } = useTeam();
  if (isPending) return <Loading />;
  if (error) return <Screen><ErrorBox error={error} onRetry={refetch} /></Screen>;
  return <SettingsForm team={team} />;
}

function SettingsForm({ team }: { team: MyTeam }) {
  const router = useRouter();
  const teamId = team.id;
  const isAdmin = team.my_role === "admin";
  const [name, setName] = useState(team.name);
  const [chName, setChName] = useState(team.cricheroes_team_name ?? "");

  const save = useAction(() => api.updateTeam(teamId, { name: name.trim(), cricheroes_team_name: chName.trim() || null }), {
    invalidate: [keys.team(teamId), keys.teams],
    onSuccess: () => router.back(),
  });
  const leave = useAction(() => api.leaveTeam(teamId), {
    invalidate: [keys.teams],
    errorTitle: "Couldn't leave",
    onSuccess: () => router.dismissTo("/"),
  });

  return (
    <Screen>
      {isAdmin ? (
        <Card style={{ gap: GAP.md }}>
          <Field label="Team name" value={name} onChangeText={setName} autoCapitalize="words" />
          <Field
            label="Name on CricHeroes"
            value={chName}
            onChangeText={setChName}
            hint="Exactly as on scorecards. Used to pick your innings."
          />
          <Button title="Save" onPress={() => save.mutate(undefined)} loading={save.isPending} disabled={!name.trim()} />
        </Card>
      ) : (
        <Muted>Only admins can change team details.</Muted>
      )}
      <Button
        kind="danger"
        title="Leave team"
        loading={leave.isPending}
        onPress={() =>
          Alert.alert(`Leave ${team.name}?`, "Your points stay with the team. You can rejoin with a new invite.", [
            { text: "Cancel", style: "cancel" },
            { text: "Leave", style: "destructive", onPress: () => leave.mutate(undefined) },
          ])
        }
      />
    </Screen>
  );
}
