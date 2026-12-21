// Fallback when the page can't be read: paste or type the scorecard as JSON.
// Also accepts the JSON printed by running mobile/scorecard-extractor.js in desktop Chrome DevTools.
import { useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { Text } from "react-native";

import { C } from "@/components/theme";
import { Button, Field, Muted, Notice, Row, Screen } from "@/components/ui";
import { api } from "@/lib/api";
import { keys, useTeam } from "@/lib/queries";
import { parsePasted } from "@/lib/refresh";

function template(ours: string, opponent: string) {
  return JSON.stringify(
    {
      source: "manual",
      innings: [
        {
          batting_team: ours,
          bowling_team: opponent,
          batting: [{ name: "Player Name", dismissal: "c Fielder b Bowler", runs: 0, balls: 0, fours: 0, sixes: 0 }],
          bowling: [{ name: "Their Bowler", overs: "4", maidens: 0, runs: 0, wickets: 0, wides: 0, no_balls: 0 }],
          did_not_bat: [],
        },
        {
          batting_team: opponent,
          bowling_team: ours,
          batting: [{ name: "Their Batter", dismissal: "b Player Name", runs: 0, balls: 0, fours: 0, sixes: 0 }],
          bowling: [{ name: "Player Name", overs: "4", maidens: 0, runs: 0, wickets: 0, wides: 0, no_balls: 0 }],
          did_not_bat: [],
        },
      ],
    },
    null,
    2,
  );
}

export default function ManualEntry() {
  const { matchId } = useLocalSearchParams<{ matchId: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const { teamId, data: team } = useTeam();
  const ours = team?.cricheroes_team_name || team?.name || "Our team";
  const [text, setText] = useState(() => template(ours, "Opponent"));
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const r = parsePasted(text);
    if ("error" in r) {
      setError(r.error);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.ingest(matchId, r.payload, ours);
      await Promise.all([
        qc.invalidateQueries({ queryKey: keys.match(matchId) }),
        qc.invalidateQueries({ queryKey: keys.matches(teamId) }),
        qc.invalidateQueries({ queryKey: keys.players(teamId) }),
      ]);
      if (res.warnings.length) setWarnings(res.warnings);
      else router.back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (warnings) {
    return (
      <Screen>
        <Notice>
          <Text style={{ color: C.warn, fontWeight: "700" }}>Scorecard added. Check these:</Text>
          {warnings.map((w, i) => (
            <Text key={i} style={{ color: C.warn }}>
              • {w}
            </Text>
          ))}
        </Notice>
        <Button title="Done" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Muted>
        One entry per innings. Your team is “{ours}”. Dismissals like “c Fielder b Bowler”, “st Keeper b Bowler” and
        “run out (A/B)” give fielding points.
      </Muted>
      <Row>
        <Button
          small
          kind="secondary"
          title="Paste from clipboard"
          onPress={async () => {
            const t = await Clipboard.getStringAsync();
            if (t) setText(t);
          }}
        />
        <Button small kind="ghost" title="Reset template" onPress={() => setText(template(ours, "Opponent"))} />
      </Row>
      <Field
        label="Scorecard JSON"
        value={text}
        onChangeText={setText}
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        style={{ minHeight: 360, fontFamily: "monospace", fontSize: 13 }}
      />
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <Button title="Use this scorecard" onPress={submit} loading={busy} />
    </Screen>
  );
}
