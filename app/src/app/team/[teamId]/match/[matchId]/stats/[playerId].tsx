import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { View } from "react-native";

import { GAP } from "@/components/theme";
import { Button, Card, ErrorBox, Field, H2, Loading, Muted, Row, Screen } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction } from "@/lib/mutate";
import { keys, useMatch, useTeamId } from "@/lib/queries";

// Mirrors RAW_FIELDS in backend/scoring/engine.py.
const GROUPS: { title: string; fields: [string, string][] }[] = [
  { title: "Batting", fields: [["runs", "Runs"], ["balls_faced", "Balls faced"], ["fours", "Fours"], ["sixes", "Sixes"]] },
  {
    title: "Bowling",
    fields: [
      ["balls_bowled", "Balls bowled"],
      ["runs_conceded", "Runs conceded"],
      ["wickets", "Wickets"],
      ["maidens", "Maidens"],
      ["wides", "Wides"],
      ["no_balls", "No-balls"],
    ],
  },
  {
    title: "Fielding",
    fields: [["catches", "Catches"], ["stumpings", "Stumpings"], ["run_outs", "Run outs"], ["joint_run_outs", "Joint run outs"]],
  },
];

export default function StatsOverride() {
  const { matchId, playerId } = useLocalSearchParams<{ matchId: string; playerId: string }>();
  const router = useRouter();
  const teamId = useTeamId();
  const q = useMatch(matchId);
  const player = q.data?.players.find((p) => p.player_id === playerId);
  const initial = useMemo(() => {
    const out: Record<string, string> = {};
    GROUPS.forEach((g) => g.fields.forEach(([k]) => (out[k] = String(player?.stats[k] ?? 0))));
    return out;
  }, [player]);
  const [vals, setVals] = useState<Record<string, string> | null>(null);
  const form = vals ?? initial;

  const invalidate = [keys.match(matchId), ["team", teamId, "dashboard"]];
  const save = useAction((o: Record<string, number>) => api.overrideStats(matchId, playerId, o), {
    invalidate,
    onSuccess: () => router.back(),
  });

  if (q.isPending) return <Loading />;
  if (q.error) return <Screen><ErrorBox error={q.error} onRetry={q.refetch} /></Screen>;
  if (!player) return <Screen><Muted>This player has no stats in this match.</Muted></Screen>;

  const bad = Object.entries(form).filter(([, v]) => !/^\d+$/.test(v.trim()));

  function submit() {
    // Overrides replace the previous set, so keep earlier corrections and add the changed fields.
    const overrides: Record<string, number> = {};
    for (const [k, v] of Object.entries(player!.overrides)) if (typeof v === "number") overrides[k] = v;
    for (const [k, v] of Object.entries(form)) {
      const n = Number(v);
      if (n !== Number(player!.stats[k] ?? 0)) overrides[k] = n;
    }
    save.mutate(overrides);
  }

  const edited = Object.keys(player.overrides).length > 0;

  return (
    <>
      <Stack.Screen options={{ title: player.display_name }} />
      <Screen>
        <Muted>Corrections stay when the scorecard is refreshed. Points update when you save.</Muted>
        {GROUPS.map((g) => (
          <Card key={g.title} style={{ gap: GAP.sm }}>
            <H2>{g.title}</H2>
            <Row style={{ flexWrap: "wrap", alignItems: "flex-start" }}>
              {g.fields.map(([k, label]) => (
                <View key={k} style={{ width: "47%" }}>
                  <Field
                    label={label + (k in player.overrides ? " *" : "")}
                    value={form[k]}
                    keyboardType="number-pad"
                    onChangeText={(v) => setVals({ ...form, [k]: v })}
                  />
                </View>
              ))}
            </Row>
          </Card>
        ))}
        {edited ? <Muted>* corrected by an admin</Muted> : null}
        <Button title="Save corrections" onPress={submit} loading={save.isPending} disabled={bad.length > 0} />
        {edited ? (
          <Button kind="ghost" title="Undo all corrections" onPress={() => save.mutate({})} disabled={save.isPending} />
        ) : null}
      </Screen>
    </>
  );
}
