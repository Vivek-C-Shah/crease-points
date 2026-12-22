import { useRouter } from "expo-router";
import { useState } from "react";

import { Button, Field, Screen } from "@/components/ui";
import { api } from "@/lib/api";
import { isIsoDate, today } from "@/lib/format";
import { isCricheroesUrl, resolveShortLink } from "@/lib/links";
import { useAction } from "@/lib/mutate";
import { keys, useTeamId } from "@/lib/queries";

export default function NewMatch() {
  const router = useRouter();
  const teamId = useTeamId();
  const [opponent, setOpponent] = useState("");
  const [date, setDate] = useState(today());
  const [season, setSeason] = useState("");
  const [url, setUrl] = useState("");

  const urlBad = !!url.trim() && !isCricheroesUrl(url);
  const dateBad = !!date && !isIsoDate(date);
  const create = useAction(
    async () =>
      api.createMatch(teamId, {
        opponent: opponent.trim() || undefined,
        played_at: date || undefined,
        season: season.trim() || undefined,
        source_url: url.trim() ? await resolveShortLink(url) : undefined,
      }),
    {
      invalidate: [keys.matches(teamId)],
      onSuccess: (m) => {
        router.back();
        router.push(m.source_url ? `/team/${teamId}/match/${m.id}/refresh` : `/team/${teamId}/match/${m.id}`);
      },
    },
  );

  return (
    <Screen>
      <Field
        label="CricHeroes scorecard link"
        value={url}
        onChangeText={setUrl}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        placeholder="https://chshare.link/scorecard/..."
        hint="In CricHeroes, open the match, tap Share and copy the link."
        error={urlBad ? "That doesn't look like a CricHeroes link." : undefined}
      />
      <Field label="Opponent" value={opponent} onChangeText={setOpponent} autoCapitalize="words" hint="Filled in from the scorecard if left empty." />
      <Field
        label="Date played"
        value={date}
        onChangeText={setDate}
        placeholder="YYYY-MM-DD"
        autoCapitalize="none"
        error={dateBad ? "Use YYYY-MM-DD, e.g. 2026-12-21." : undefined}
      />
      <Field label="Season" value={season} onChangeText={setSeason} placeholder="2026-27" hint="Optional. Used to filter the leaderboard." />
      <Button title={url.trim() ? "Add and fetch scorecard" : "Add match"} onPress={() => create.mutate(undefined)} loading={create.isPending} disabled={urlBad || dateBad} />
    </Screen>
  );
}
