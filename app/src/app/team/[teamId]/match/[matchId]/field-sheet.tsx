import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, usePreventRemove, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Text, View } from "react-native";

import { C, GAP } from "@/components/theme";
import { Button, Card, Divider, ErrorBox, Loading, Muted, Notice, Row, Screen, Stepper, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { changedCells, type Counts } from "@/lib/fieldsheet";
import { pts } from "@/lib/format";
import { useAction } from "@/lib/mutate";
import { keys, useTeam } from "@/lib/queries";

export default function FieldSheetScreen() {
  const { matchId } = useLocalSearchParams<{ matchId: string }>();
  const router = useRouter();
  const { teamId, isAdmin } = useTeam();
  const sheet = useQuery({ queryKey: keys.fieldSheet(matchId), queryFn: () => api.fieldSheet(matchId) });
  const [local, setLocal] = useState<Counts>({});
  const [showAll, setShowAll] = useState(false);

  const server: Counts = Object.fromEntries((sheet.data?.players ?? []).map((p) => [p.player_id, p.counts]));
  const changes = changedCells(server, local);
  const dirty = Object.keys(changes).length > 0;

  const save = useAction(() => api.saveFieldSheet(matchId, changes), {
    invalidate: [keys.fieldSheet(matchId), keys.match(matchId), ["team", teamId, "dashboard"]],
    onSuccess: () => setLocal({}),
  });

  // Don't lose taps by swiping back with unsaved changes.
  usePreventRemove(dirty && !save.isPending, ({ repeat }) => {
    Alert.alert("Discard changes?", "Your field sheet changes aren't saved.", [
      { text: "Keep editing", style: "cancel" },
      {
        text: "Discard",
        style: "destructive",
        onPress: () => {
          setLocal({});
          repeat();
        },
      },
    ]);
  });

  // Leave once the save has landed and the local edits are cleared.
  useEffect(() => {
    if (save.isSuccess && !dirty) router.back();
  }, [save.isSuccess, dirty, router]);

  if (sheet.isPending) return <Loading />;
  if (sheet.error) return <Screen><ErrorBox error={sheet.error} onRetry={sheet.refetch} /></Screen>;
  const { rules, players, status } = sheet.data;
  const editable = isAdmin && status === "draft";
  const played = players.filter((p) => p.played);
  const shown = showAll || played.length === 0 ? players : played;

  const value = (pid: string, rid: string) => local[pid]?.[rid] ?? server[pid]?.[rid] ?? 0;
  const set = (pid: string, rid: string, n: number) => setLocal((l) => ({ ...l, [pid]: { ...l[pid], [rid]: n } }));

  if (rules.length === 0) {
    return (
      <Screen>
        <Notice>No manual rules are switched on. Add one in Points rules.</Notice>
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Screen>
        {!editable ? <Notice>{status === "published" ? "Reopen the match to change the field sheet." : "Only admins can change the field sheet."}</Notice> : null}
        <Muted>{rules.map((r) => `${r.label} ${pts(r.points, true)}`).join("  ·  ")}</Muted>
        {shown.map((p) => (
          <Card key={p.player_id} style={{ gap: GAP.sm }}>
            <Row>
              <Txt style={{ flex: 1, fontWeight: "700" }}>{p.display_name}</Txt>
              {!p.played ? <Muted style={{ fontSize: 12 }}>not in scorecard</Muted> : null}
            </Row>
            <Divider />
            {rules.map((r) => (
              <Row key={r.id} style={{ justifyContent: "space-between" }}>
                <View style={{ flex: 1 }}>
                  <Txt>{r.label}</Txt>
                  <Text style={{ fontSize: 12, color: r.points < 0 ? C.minus : C.plus }}>{pts(r.points, true)} each</Text>
                </View>
                <Stepper
                  label={`${r.label} for ${p.display_name}`}
                  value={value(p.player_id, r.id)}
                  onChange={(n) => set(p.player_id, r.id, n)}
                  disabled={!editable}
                />
              </Row>
            ))}
          </Card>
        ))}
        {played.length > 0 && played.length < players.length ? (
          <Button
            kind="ghost"
            title={showAll ? "Show only players in this match" : `Show whole squad (${players.length - played.length} more)`}
            onPress={() => setShowAll((v) => !v)}
          />
        ) : null}
        <View style={{ height: 72 }} />
      </Screen>
      {editable ? (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: GAP.lg, backgroundColor: C.bg, borderTopWidth: 1, borderColor: C.line }}>
          <Button title={dirty ? "Save field sheet" : "No changes"} onPress={() => save.mutate(undefined)} loading={save.isPending} disabled={!dirty} />
        </View>
      ) : null}
    </View>
  );
}
