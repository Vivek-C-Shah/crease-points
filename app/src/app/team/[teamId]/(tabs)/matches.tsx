import { useRouter } from "expo-router";
import { View } from "react-native";

import { Badge, Button, Card, Divider, Empty, ErrorBox, ListItem, Loading, Screen } from "@/components/ui";
import { day, matchTitle } from "@/lib/format";
import { useMatches, useTeam } from "@/lib/queries";

export default function MatchesScreen() {
  const router = useRouter();
  const { teamId, isAdmin } = useTeam();
  const matches = useMatches(teamId);

  return (
    <Screen refreshing={matches.isRefetching} onRefresh={matches.refetch}>
      {isAdmin ? <Button title="Add match" onPress={() => router.push(`/team/${teamId}/match/new`)} /> : null}
      {matches.isPending ? (
        <Loading />
      ) : matches.error ? (
        <ErrorBox error={matches.error} onRetry={matches.refetch} />
      ) : matches.data.length === 0 ? (
        <Empty
          title="No matches yet"
          body={isAdmin ? "Add a match and paste its CricHeroes scorecard link." : "Your admins haven't added a match yet."}
        />
      ) : (
        <Card style={{ padding: 0, overflow: "hidden" }}>
          {matches.data.map((m, i) => (
            <View key={m.id}>
              {i > 0 ? <Divider /> : null}
              <ListItem
                title={matchTitle(m)}
                subtitle={[day(m.played_at), m.season, m.fetched_at ? null : "No scorecard yet"].filter(Boolean).join(" · ")}
                right={m.status === "published" ? <Badge text="Published" tone="good" /> : <Badge text="Draft" tone="warn" />}
                onPress={() => router.push(`/team/${teamId}/match/${m.id}`)}
              />
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}
