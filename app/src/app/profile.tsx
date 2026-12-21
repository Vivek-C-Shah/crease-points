import { useState } from "react";

import { GAP } from "@/components/theme";
import { Button, Card, Field, Muted, Screen, Txt } from "@/components/ui";
import { api, API_URL } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction } from "@/lib/mutate";

export default function Profile() {
  const { user, setUser, signOut } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const save = useAction((n: string) => api.updateMe(n), { onSuccess: (u) => setUser(u) });

  return (
    <Screen>
      <Card style={{ gap: GAP.md }}>
        <Txt>{user?.phone}</Txt>
        <Field label="Your name" value={name} onChangeText={setName} autoCapitalize="words" />
        <Button
          title="Save"
          onPress={() => save.mutate(name.trim())}
          loading={save.isPending}
          disabled={!name.trim() || name.trim() === user?.name}
        />
      </Card>
      <Button kind="danger" title="Sign out" onPress={signOut} />
      <Muted>Server: {API_URL}</Muted>
    </Screen>
  );
}
