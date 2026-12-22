import { Tabs, useRouter } from "expo-router";
import { Text, View, type ColorValue } from "react-native";

import { C } from "@/components/theme";
import { Button } from "@/components/ui";
import { useTeam } from "@/lib/queries";

function Icon({ glyph, color }: { glyph: string; color: ColorValue }) {
  return (
    <View style={{ width: 28, alignItems: "center" }}>
      <Text style={{ color, fontSize: 18, fontWeight: "700" }}>{glyph}</Text>
    </View>
  );
}

export default function TeamTabs() {
  const router = useRouter();
  const { data: team } = useTeam();
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: C.bg },
        headerShadowVisible: false,
        headerTitleStyle: { color: C.ink, fontWeight: "700" },
        sceneStyle: { backgroundColor: C.bg },
        tabBarActiveTintColor: C.primary,
        tabBarInactiveTintColor: C.faint,
        tabBarStyle: { backgroundColor: C.card, borderTopColor: C.line },
        headerLeft: () => <Button small kind="ghost" title="Teams" onPress={() => router.navigate("/")} />,
      }}>
      <Tabs.Screen
        name="index"
        options={{ title: team?.name ?? "Dashboard", tabBarLabel: "Dashboard", tabBarIcon: ({ color }) => <Icon glyph="★" color={color} /> }}
      />
      <Tabs.Screen
        name="ranking"
        options={{ title: "Ranking", tabBarIcon: ({ color }) => <Icon glyph="▲" color={color} /> }}
      />
      <Tabs.Screen
        name="matches"
        options={{ title: "Matches", tabBarIcon: ({ color }) => <Icon glyph="●" color={color} /> }}
      />
      <Tabs.Screen
        name="squad"
        options={{ title: "Squad", tabBarIcon: ({ color }) => <Icon glyph="☰" color={color} /> }}
      />
      <Tabs.Screen
        name="more"
        options={{ title: "More", tabBarIcon: ({ color }) => <Icon glyph="⋯" color={color} /> }}
      />
    </Tabs>
  );
}
