// Opened from creasepoints://invite/{token} or https://creasepoints.app/invite/{token}.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";

import { GAP } from "@/components/theme";
import { Button, Card, ErrorBox, H1, Loading, Muted, Notice, Screen, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { keys } from "@/lib/queries";

export default function InviteScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const { user, setPendingInvite } = useAuth();
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview = useQuery({ queryKey: keys.invite(token), queryFn: () => api.previewInvite(token) });

  // Arriving here signed in clears any invite saved before sign-in.
  useEffect(() => {
    if (user) void setPendingInvite(null);
  }, [user, setPendingInvite]);

  if (preview.isPending) return <Loading />;
  if (preview.error) {
    return (
      <Screen>
        <ErrorBox error={preview.error} onRetry={preview.refetch} />
      </Screen>
    );
  }
  const inv = preview.data;

  async function join() {
    if (!user) {
      await setPendingInvite(token);
      router.replace("/sign-in");
      return;
    }
    setJoining(true);
    setError(null);
    try {
      const team = await api.acceptInvite(token);
      await qc.invalidateQueries({ queryKey: keys.teams });
      router.replace(`/team/${team.id}`);
    } catch (e) {
      setError((e as Error).message);
      setJoining(false);
    }
  }

  return (
    <Screen>
      <Card style={{ gap: GAP.md }}>
        <Muted>You’re invited to join</Muted>
        <H1>{inv.team_name}</H1>
        {inv.player_name ? <Txt>You’ll join as {inv.player_name}.</Txt> : null}
        {inv.valid ? (
          <Button title={user ? "Join team" : "Sign in to join"} onPress={join} loading={joining} />
        ) : (
          <Notice tone="bad">This invite has expired or was used up. Ask an admin for a new link.</Notice>
        )}
        {error ? <Notice tone="bad">{error}</Notice> : null}
      </Card>
      {user ? <Button kind="ghost" title="Not now" onPress={() => router.replace("/")} /> : null}
    </Screen>
  );
}
