import { useRouter } from "expo-router";
import { useState } from "react";

import { Button, Field, Muted, Screen } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction } from "@/lib/mutate";
import { keys } from "@/lib/queries";

export default function NewTeam() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [chName, setChName] = useState("");
  const create = useAction(() => api.createTeam({ name: name.trim(), cricheroes_team_name: chName.trim() || null }), {
    invalidate: [keys.teams],
    onSuccess: (t) => router.replace(`/team/${t.id}`),
  });

  return (
    <Screen>
      <Field label="Team name" value={name} onChangeText={setName} autoCapitalize="words" autoFocus />
      <Field
        label="Name on CricHeroes"
        value={chName}
        onChangeText={setChName}
        autoCapitalize="words"
        hint="Exactly as it shows on scorecards. Used to tell your innings from the opponent's."
      />
      <Muted>You’ll be the team admin. Default points rules are set up for you and can be changed any time.</Muted>
      <Button title="Create team" onPress={() => create.mutate(undefined)} loading={create.isPending} disabled={!name.trim()} />
    </Screen>
  );
}
