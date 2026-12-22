import { Stack } from "expo-router";

import { stackOptions } from "@/components/theme";

export default function TeamStack() {
  return (
    <Stack screenOptions={stackOptions}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="match/new" options={{ title: "New match", presentation: "modal" }} />
      <Stack.Screen name="match/[matchId]/index" options={{ title: "Match" }} />
      <Stack.Screen name="match/[matchId]/refresh" options={{ title: "Refresh scorecard" }} />
      <Stack.Screen name="match/[matchId]/manual" options={{ title: "Enter scorecard" }} />
      <Stack.Screen name="match/[matchId]/field-sheet" options={{ title: "Field sheet" }} />
      <Stack.Screen name="match/[matchId]/summary" options={{ title: "Match summary" }} />
      <Stack.Screen name="match/[matchId]/edit" options={{ title: "Match details", presentation: "modal" }} />
      <Stack.Screen name="match/[matchId]/stats/[playerId]" options={{ title: "Correct stats", presentation: "modal" }} />
      <Stack.Screen name="player/[playerId]" options={{ title: "Player" }} />
      <Stack.Screen name="invite" options={{ title: "Invite teammates" }} />
      <Stack.Screen name="settings" options={{ title: "Team settings" }} />
      <Stack.Screen name="rules/index" options={{ title: "Points rules" }} />
      <Stack.Screen name="rules/[ruleId]" options={{ title: "Rule", presentation: "modal" }} />
    </Stack>
  );
}
