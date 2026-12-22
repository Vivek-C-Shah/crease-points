// Refresh: load the CricHeroes scorecard on this phone, extract it, review, send to the server.
// The page is loaded here rather than by the server because CricHeroes blocks non-browser traffic.
import { useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, Switch, Text, View } from "react-native";
import { WebView } from "react-native-webview";

import { C, GAP } from "@/components/theme";
import { Button, Card, Chip, ErrorBox, H2, Label, Loading, Muted, Notice, Row, Screen, Txt } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { keys, useMatch, useTeam } from "@/lib/queries";
import { buildInjection, guessOurTeam, parseMessage, readPayload, type RefreshMessage } from "@/lib/refresh";
import type { IngestResult, ScorecardPayload } from "@/lib/schemas";

type Phase =
  | { kind: "loading" }
  | { kind: "failed"; reason: string; msg?: RefreshMessage }
  | { kind: "review"; payload: ScorecardPayload; msg: RefreshMessage }
  | { kind: "sending"; payload: ScorecardPayload }
  | { kind: "done"; result: IngestResult };

export default function RefreshScreen() {
  const { matchId } = useLocalSearchParams<{ matchId: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const { teamId, data: team } = useTeam();
  const match = useMatch(matchId);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [showPage, setShowPage] = useState(false);
  const [capture, setCapture] = useState(false);
  const [captureNote, setCaptureNote] = useState<string | null>(null);
  const [ourTeam, setOurTeam] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const injection = useMemo(() => buildInjection({ capture }), [capture]);

  if (match.isPending) return <Loading />;
  if (match.error) return <Screen><ErrorBox error={match.error} onRetry={match.refetch} /></Screen>;
  const url = match.data.match.source_url;
  if (!url) {
    return (
      <Screen>
        <Notice>Add the CricHeroes link to this match first.</Notice>
        <Button title="Add link" onPress={() => router.replace(`/team/${teamId}/match/${matchId}/edit`)} />
      </Screen>
    );
  }

  async function onMessage(raw: string) {
    const msg = parseMessage(raw);
    if (!msg) return;
    if (capture && msg.html) {
      setCaptureNote("Saving page…");
      api
        .capture(matchId, { url: msg.url, title: msg.title, html: msg.html, extracted: { ok: msg.ok, error: msg.error, payload: msg.payload, hasNextData: msg.hasNextData } })
        .then((r) => setCaptureNote(`Page saved on the server as ${r.saved}`))
        .catch((e) => setCaptureNote(e instanceof ApiError && e.status === 404 ? "Capture is off on the server (set CAPTURE_DIR)." : `Couldn't save page: ${(e as Error).message}`));
    }
    // A later success (after a Cloudflare check reloads the page) replaces an earlier failure.
    if (phase.kind !== "loading" && phase.kind !== "failed") return;
    const read = readPayload(msg);
    if ("error" in read) {
      setPhase({ kind: "failed", reason: read.error, msg });
      return;
    }
    const names = [...new Set(read.payload.innings.flatMap((i) => [i.batting_team, i.bowling_team]).filter(Boolean))];
    setOurTeam(guessOurTeam(names, team?.cricheroes_team_name ?? null, team?.name ?? ""));
    setPhase({ kind: "review", payload: read.payload, msg });
    setShowPage(false);
  }

  async function send(payload: ScorecardPayload) {
    setPhase({ kind: "sending", payload });
    try {
      const result = await api.ingest(matchId, payload, ourTeam ?? undefined);
      await Promise.all([
        qc.invalidateQueries({ queryKey: keys.match(matchId) }),
        qc.invalidateQueries({ queryKey: keys.matches(teamId) }),
        qc.invalidateQueries({ queryKey: keys.players(teamId) }),
        qc.invalidateQueries({ queryKey: keys.fieldSheet(matchId) }),
      ]);
      setPhase({ kind: "done", result });
    } catch (e) {
      setPhase({ kind: "failed", reason: (e as Error).message });
    }
  }

  function retry() {
    setPhase({ kind: "loading" });
    setReloadKey((k) => k + 1);
  }

  const teams =
    phase.kind === "review"
      ? [...new Set(phase.payload.innings.flatMap((i) => [i.batting_team, i.bowling_team]).filter(Boolean))]
      : [];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{ padding: GAP.lg, gap: GAP.md }}>
        {phase.kind === "loading" ? (
          <Row>
            <ActivityIndicator color={C.primary} />
            <Txt>Reading the scorecard from CricHeroes…</Txt>
          </Row>
        ) : null}
        <Row style={{ justifyContent: "space-between" }}>
          <Button small kind="ghost" title={showPage ? "Hide page" : "Show page"} onPress={() => setShowPage((v) => !v)} />
          <Row>
            <Muted style={{ fontSize: 13 }}>Save page for calibration</Muted>
            <Switch value={capture} onValueChange={(v) => { setCapture(v); retry(); }} trackColor={{ true: C.primary }} />
          </Row>
        </Row>
        {captureNote ? <Muted>{captureNote}</Muted> : null}
      </View>

      {/* Kept mounted so a Cloudflare check can finish; shown on demand. */}
      <View style={showPage ? { flex: 1, borderTopWidth: 1, borderColor: C.line } : { height: 1, opacity: 0 }}>
        <WebView
          key={`${reloadKey}-${capture}`}
          source={{ uri: url }}
          injectedJavaScript={injection}
          injectedJavaScriptForMainFrameOnly
          onMessage={(e) => void onMessage(e.nativeEvent.data)}
          onError={(e) => setPhase({ kind: "failed", reason: `Couldn't load the page: ${e.nativeEvent.description}` })}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          setSupportMultipleWindows={false}
          // Stay in the page: a short link or banner may try to open the CricHeroes app or Play Store.
          onShouldStartLoadWithRequest={(r) => /^(https?|about|data|blob):/i.test(r.url)}
        />
      </View>

      {!showPage ? (
        <Screen>
          {phase.kind === "failed" ? (
            <Card style={{ gap: GAP.sm }}>
              <H2>Couldn’t read the scorecard</H2>
              <Txt>{phase.reason}</Txt>
              {phase.msg?.title ? <Muted>Page: {phase.msg.title}</Muted> : null}
              <Muted>If the page asks you to verify you’re human, tap Show page and complete it.</Muted>
              <Button title="Try again" onPress={retry} />
              <Button kind="secondary" title="Show page" onPress={() => setShowPage(true)} />
              <Button kind="ghost" title="Type the scorecard instead" onPress={() => router.replace(`/team/${teamId}/match/${matchId}/manual`)} />
            </Card>
          ) : null}

          {phase.kind === "review" ? (
            <>
              {phase.payload.innings.map((inn, i) => (
                <Card key={i} style={{ gap: GAP.xs }}>
                  <Label>Innings {i + 1}</Label>
                  <Txt style={{ fontWeight: "700" }}>{inn.batting_team} batting</Txt>
                  <Muted>
                    {inn.batting.length} batters · {inn.bowling.length} bowlers of {inn.bowling_team || "?"}
                    {inn.did_not_bat.length ? ` · ${inn.did_not_bat.length} did not bat` : ""}
                  </Muted>
                  <Muted numberOfLines={2}>{topScore(inn.batting)}</Muted>
                </Card>
              ))}
              <Card style={{ gap: GAP.sm }}>
                <Label>Which side is yours?</Label>
                <Row style={{ flexWrap: "wrap" }}>
                  {teams.map((t) => (
                    <Chip key={t} label={t} on={ourTeam === t} onPress={() => setOurTeam(t)} />
                  ))}
                </Row>
                {!ourTeam ? <Text style={{ color: C.warn }}>Pick your team so points go to the right players.</Text> : null}
              </Card>
              <Button title="Use this scorecard" disabled={!ourTeam} onPress={() => send(phase.payload)} />
              <Button kind="ghost" title="Read the page again" onPress={retry} />
            </>
          ) : null}

          {phase.kind === "sending" ? <Loading /> : null}

          {phase.kind === "done" ? (
            <Card style={{ gap: GAP.sm }}>
              <H2>Scorecard added</H2>
              <Txt>
                {phase.result.players} players scored{phase.result.opponent ? ` against ${phase.result.opponent}` : ""}.
              </Txt>
              {phase.result.warnings.length ? (
                <Notice>
                  <Text style={{ color: C.warn, fontWeight: "700" }}>Check these</Text>
                  {phase.result.warnings.map((w, i) => (
                    <Text key={i} style={{ color: C.warn }}>
                      • {w}
                    </Text>
                  ))}
                </Notice>
              ) : null}
              <Button title="Fill the field sheet" onPress={() => router.replace(`/team/${teamId}/match/${matchId}/field-sheet`)} />
              <Button kind="secondary" title="See points" onPress={() => router.back()} />
            </Card>
          ) : null}
        </Screen>
      ) : null}
    </View>
  );
}

function topScore(batting: { name: string; runs: number; balls: number }[]): string {
  const top = [...batting].sort((a, b) => b.runs - a.runs)[0];
  return top ? `Top score: ${top.name} ${top.runs} (${top.balls})` : "No batters found";
}
