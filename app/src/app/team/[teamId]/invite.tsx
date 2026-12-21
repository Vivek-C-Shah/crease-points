import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { Alert, Linking, Share, Text } from "react-native";

import { C, GAP } from "@/components/theme";
import { Button, Card, Chip, Field, H2, Label, Muted, Notice, Row, Screen } from "@/components/ui";
import { api } from "@/lib/api";
import { day } from "@/lib/format";
import { useAction } from "@/lib/mutate";
import { useTeamId } from "@/lib/queries";
import type { Invite } from "@/lib/schemas";

const USES = [1, 5, 20];
const EXPIRY = [
  { h: 24, label: "1 day" },
  { h: 72, label: "3 days" },
  { h: 24 * 7, label: "1 week" },
];

export default function InviteScreen() {
  const teamId = useTeamId();
  const [phone, setPhone] = useState("");
  const [uses, setUses] = useState(1);
  const [hours, setHours] = useState(72);
  const [invite, setInvite] = useState<Invite | null>(null);
  const create = useAction(
    () => api.createInvite(teamId, { phone: phone.trim() || undefined, max_uses: phone.trim() ? 1 : uses, expires_in_hours: hours }),
    { onSuccess: setInvite },
  );
  const revoke = useAction((token: string) => api.revokeInvite(teamId, token), { onSuccess: () => setInvite(null) });

  async function openWhatsApp(inv: Invite) {
    try {
      await Linking.openURL(inv.whatsapp_url);
    } catch {
      // No WhatsApp: fall back to the system share sheet.
      await Share.share({ message: inv.message });
    }
  }

  return (
    <Screen>
      {!invite ? (
        <Card style={{ gap: GAP.md }}>
          <Field
            label="Teammate's number (optional)"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            hint="With a number, only that phone can use the link and WhatsApp opens their chat."
          />
          {!phone.trim() ? (
            <>
              <Label>How many people can use it</Label>
              <Row>
                {USES.map((u) => (
                  <Chip key={u} label={u === 1 ? "1 person" : `${u} people`} on={uses === u} onPress={() => setUses(u)} />
                ))}
              </Row>
            </>
          ) : null}
          <Label>Expires after</Label>
          <Row>
            {EXPIRY.map((e) => (
              <Chip key={e.h} label={e.label} on={hours === e.h} onPress={() => setHours(e.h)} />
            ))}
          </Row>
          <Button title="Create invite link" onPress={() => create.mutate(undefined)} loading={create.isPending} />
        </Card>
      ) : (
        <Card style={{ gap: GAP.md }}>
          <H2>Invite ready</H2>
          <Text selectable style={{ fontSize: 15, color: C.ink }}>{invite.link}</Text>
          <Muted>
            Works for {invite.max_uses === 1 ? "1 person" : `${invite.max_uses} people`} until {day(invite.expires_at)}.
          </Muted>
          <Button title="Share on WhatsApp" onPress={() => openWhatsApp(invite)} />
          <Row>
            <Button
              style={{ flex: 1 }}
              kind="secondary"
              title="Copy link"
              onPress={async () => {
                await Clipboard.setStringAsync(invite.link);
                Alert.alert("Copied", "Invite link copied.");
              }}
            />
            <Button style={{ flex: 1 }} kind="secondary" title="Other apps" onPress={() => Share.share({ message: invite.message })} />
          </Row>
          <Button kind="ghost" title="Make another link" onPress={() => setInvite(null)} />
          <Button kind="danger" title="Revoke this link" onPress={() => revoke.mutate(invite.token)} loading={revoke.isPending} />
        </Card>
      )}
      <Notice tone="good">Teammates tap the link, sign in with their number and land in the team.</Notice>
    </Screen>
  );
}
