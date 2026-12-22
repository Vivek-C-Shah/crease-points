import { Tabs, useRouter } from "expo-router";
import { Pressable, Text } from "react-native";

import { Icon } from "@/components/icon";
import { TabBar } from "@/components/tabbar";
import { C, F } from "@/components/theme";
import { useTeam } from "@/lib/queries";

export default function TeamTabs() {
  const router = useRouter();
  const { data: team } = useTeam();
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerStyle: { backgroundColor: C.bg },
        headerShadowVisible: false,
        headerTitleStyle: { color: C.ink, fontFamily: F.display, fontSize: 24 },
        sceneStyle: { backgroundColor: C.bg },
        headerLeft: () => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Switch team"
            onPress={() => router.navigate("/")}
            hitSlop={8}
            style={({ pressed }) => ({
              marginLeft: 12,
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              backgroundColor: C.primarySoft,
              borderRadius: 999,
              paddingHorizontal: 12,
              paddingVertical: 6,
              opacity: pressed ? 0.7 : 1,
            })}>
            <Icon name="back" size={16} color={C.primary} />
            <Text style={{ color: C.primary, fontWeight: "700", fontSize: 13 }}>Teams</Text>
          </Pressable>
        ),
      }}>
      <Tabs.Screen name="index" options={{ title: team?.name ?? "Home", tabBarLabel: "Home" }} />
      <Tabs.Screen name="ranking" options={{ title: "Ranking" }} />
      <Tabs.Screen name="matches" options={{ title: "Matches" }} />
      <Tabs.Screen name="squad" options={{ title: "Squad" }} />
      <Tabs.Screen name="more" options={{ title: "More" }} />
    </Tabs>
  );
}
