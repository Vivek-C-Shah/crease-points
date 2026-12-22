import { useRouter, type Href } from "expo-router";
import { Text, View } from "react-native";

import { Appear, Tap } from "@/components/cricket";
import { Icon, type IconName } from "@/components/icon";
import { C, F, GAP, R } from "@/components/theme";
import { Muted, Screen } from "@/components/ui";
import { useTeam } from "@/lib/queries";

type Tile = { title: string; subtitle: string; href: Href; icon: IconName; color: string; show: boolean };

export default function MoreScreen() {
  const router = useRouter();
  const { teamId, isAdmin, data: team } = useTeam();
  const tiles: Tile[] = [
    { title: "My points", subtitle: "Your match history", href: `/team/${teamId}/player/${team?.my_player_id}`, icon: "star", color: C.primary, show: !!team?.my_player_id },
    {
      title: "Points rules",
      subtitle: isAdmin ? "Change values, add rules" : "How points work",
      href: `/team/${teamId}/rules`,
      icon: "rules",
      color: C.sky,
      show: true,
    },
    { title: "Invite", subtitle: "Share a WhatsApp link", href: `/team/${teamId}/invite`, icon: "invite", color: "#0E7C86", show: isAdmin },
    { title: "Team settings", subtitle: isAdmin ? "Name, CricHeroes, leave" : "Leave team", href: `/team/${teamId}/settings`, icon: "settings", color: C.cat.other, show: true },
    { title: "Profile", subtitle: "Your name, sign out", href: "/profile", icon: "person", color: C.red, show: true },
    { title: "Switch team", subtitle: "All your teams", href: "/", icon: "back", color: C.navy, show: true },
  ];
  const shown = tiles.filter((t) => t.show);

  return (
    <Screen>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP.sm }}>
        {shown.map((t, i) => (
          <Appear key={t.title} i={i} style={{ width: "48.5%" }}>
            <Tap
              accessibilityRole="button"
              accessibilityLabel={t.title}
              onPress={() => router.push(t.href)}
              style={{ backgroundColor: t.color, borderRadius: R.lg, padding: GAP.md, minHeight: 124, justifyContent: "space-between" }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center" }}>
                <Icon name={t.icon} size={22} color="#FFFFFF" />
              </View>
              <View>
                <Text style={{ color: "#FFFFFF", fontFamily: F.display, fontSize: 22 }}>{t.title}</Text>
                <Text style={{ color: "rgba(255,255,255,0.85)", fontSize: 13 }} numberOfLines={2}>
                  {t.subtitle}
                </Text>
              </View>
            </Tap>
          </Appear>
        ))}
      </View>
      <Muted style={{ textAlign: "center", marginTop: GAP.sm }}>{isAdmin ? "You're an admin of this team." : "You're a member of this team."}</Muted>
    </Screen>
  );
}
