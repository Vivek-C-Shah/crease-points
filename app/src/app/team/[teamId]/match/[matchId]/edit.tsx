import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";

import { Button, ErrorBox, Field, Loading, Screen } from "@/components/ui";
import { api } from "@/lib/api";
import { isIsoDate } from "@/lib/format";
import { isCricheroesUrl, resolveShortLink } from "@/lib/links";
import { useAction } from "@/lib/mutate";
import { keys, useMatch, useTeamId } from "@/lib/queries";
import type { Match } from "@/lib/schemas";

export default function EditMatch() {
  const { matchId } = useLocalSearchParams<{ matchId: string }>();
  const q = useMatch(matchId);
  if (q.isPending) return <Loading />;
  if (q.error) return <Screen><ErrorBox error={q.error} onRetry={q.refetch} /></Screen>;
  return <EditMatchForm match={q.data.match} />;
}

function EditMatchForm({ match: m }: { match: Match }) {
  const matchId = m.id;
  const router = useRouter();
  const teamId = useTeamId();
  const [form, setForm] = useState({
    opponent: m.opponent ?? "",
    played_at: m.played_at ?? "",
    season: m.season ?? "",
    source_url: m.source_url ?? "",
  });

  const invalidate = [keys.match(matchId), keys.matches(teamId), ["team", teamId, "dashboard"]];
  const save = useAction(
    async () =>
      api.updateMatch(matchId, {
        opponent: form.opponent.trim() || null,
        played_at: form.played_at || null,
        season: form.season.trim() || null,
        source_url: form.source_url.trim() ? await resolveShortLink(form.source_url) : null,
      }),
    { invalidate, onSuccess: () => router.back() },
  );
  const del = useAction(() => api.deleteMatch(matchId), {
    invalidate: [keys.matches(teamId)],
    onSuccess: () => router.dismissTo(`/team/${teamId}/matches`),
  });

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const urlBad = !!form.source_url.trim() && !isCricheroesUrl(form.source_url);
  const dateBad = !!form.played_at && !isIsoDate(form.played_at);
  const draft = m.status === "draft";

  return (
    <Screen>
      <Field label="CricHeroes scorecard link" value={form.source_url} onChangeText={set("source_url")} autoCapitalize="none" autoCorrect={false} keyboardType="url" error={urlBad ? "That doesn't look like a CricHeroes link." : undefined} />
      <Field label="Opponent" value={form.opponent} onChangeText={set("opponent")} autoCapitalize="words" />
      <Field label="Date played" value={form.played_at} onChangeText={set("played_at")} placeholder="YYYY-MM-DD" autoCapitalize="none" error={dateBad ? "Use YYYY-MM-DD." : undefined} />
      <Field label="Season" value={form.season} onChangeText={set("season")} />
      <Button title="Save" onPress={() => save.mutate(undefined)} loading={save.isPending} disabled={urlBad || dateBad} />
      {draft ? (
        <Button
          kind="danger"
          title="Delete match"
          loading={del.isPending}
          onPress={() =>
            Alert.alert("Delete this match?", "Its scorecard, field sheet and points are removed.", [
              { text: "Cancel", style: "cancel" },
              { text: "Delete", style: "destructive", onPress: () => del.mutate(undefined) },
            ])
          }
        />
      ) : null}
    </Screen>
  );
}
