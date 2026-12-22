// The match summary message, ready to copy or share to the team's WhatsApp group.
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Share, Text } from "react-native";

import { C, GAP } from "@/components/theme";
import { Button, Card, Empty, ErrorBox, Loading, Muted, Notice, Row, Screen } from "@/components/ui";
import { useMatch } from "@/lib/queries";
import { buildMatchSummary } from "@/lib/summary";

export default function SummaryScreen() {
  const { matchId } = useLocalSearchParams<{ matchId: string }>();
  const q = useMatch(matchId);
  const [copied, setCopied] = useState(false);

  if (q.isPending) return <Loading />;
  if (q.error) return <Screen><ErrorBox error={q.error} onRetry={q.refetch} /></Screen>;
  if (!q.data.players.length) return <Screen><Empty title="No points yet" body="Add the scorecard first, then the summary appears here." /></Screen>;

  const text = buildMatchSummary(q.data);
  const draft = q.data.match.status === "draft";

  async function copy() {
    await Clipboard.setStringAsync(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Screen>
      {draft ? <Notice>This match is still a draft. Fill the field sheet before sharing, so drops and misfields are included.</Notice> : null}
      <Row>
        <Button style={{ flex: 1 }} icon={copied ? "check" : "copy"} title={copied ? "Copied" : "Copy"} onPress={copy} />
        <Button style={{ flex: 1 }} kind="secondary" icon="share" title="Share" onPress={() => Share.share({ message: text })} />
      </Row>
      <Card style={{ gap: GAP.sm }}>
        <Text selectable style={{ color: C.ink, fontSize: 15, lineHeight: 22 }}>
          {text}
        </Text>
      </Card>
      <Muted>*Stars* show as bold and _underscores_ as italics in WhatsApp. Rename players to their nicknames on their player page.</Muted>
    </Screen>
  );
}
