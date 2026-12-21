import { useRouter } from "expo-router";
import { View } from "react-native";

import { Card, Divider, ListItem, Muted, Screen } from "@/components/ui";
import { useTeam } from "@/lib/queries";

export default function MoreScreen() {
  const router = useRouter();
  const { teamId, isAdmin, data: team } = useTeam();
  const items = [
    { title: "My points", subtitle: "Your match history", href: `/team/${teamId}/player/${team?.my_player_id}`, show: !!team },
    {
      title: "Points rules",
      subtitle: isAdmin ? "Change values, switch rules off, add new ones" : "How points are worked out",
      href: `/team/${teamId}/rules`,
      show: true,
    },
    { title: "Invite teammates", subtitle: "Share a WhatsApp link", href: `/team/${teamId}/invite`, show: isAdmin },
    { title: "Team settings", subtitle: isAdmin ? "Name, CricHeroes name, leave team" : "Leave team", href: `/team/${teamId}/settings`, show: true },
    { title: "Profile", subtitle: "Your name, sign out", href: "/profile", show: true },
  ].filter((i) => i.show);

  return (
    <Screen>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        {items.map((it, i) => (
          <View key={it.title}>
            {i > 0 ? <Divider /> : null}
            <ListItem title={it.title} subtitle={it.subtitle} onPress={() => router.push(it.href)} />
          </View>
        ))}
      </Card>
      <Muted>{isAdmin ? "You're an admin of this team." : "You're a member of this team."}</Muted>
    </Screen>
  );
}
