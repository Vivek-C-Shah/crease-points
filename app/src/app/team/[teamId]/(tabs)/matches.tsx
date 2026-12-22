import { useRouter } from "expo-router";
import { Text, View } from "react-native";

import { Appear, Ball, Tap } from "@/components/cricket";
import { Icon } from "@/components/icon";
import { C, F, GAP, R, SHADOW } from "@/components/theme";
import { Badge, Button, Empty, ErrorBox, Loading, Muted, Row, Screen } from "@/components/ui";
import { day, matchTitle } from "@/lib/format";
import { useMatches, useTeam } from "@/lib/queries";

export default function MatchesScreen() {
  const router = useRouter();
  const { teamId, isAdmin } = useTeam();
  const matches = useMatches(teamId);

  return (
    <Screen refreshing={matches.isRefetching} onRefresh={matches.refetch}>
      {isAdmin ? <Button icon="add" title="Add match" onPress={() => router.push(`/team/${teamId}/match/new`)} /> : null}
      {matches.isPending ? (
        <Loading label="Fetching fixtures…" />
      ) : matches.error ? (
        <ErrorBox error={matches.error} onRetry={matches.refetch} />
      ) : matches.data.length === 0 ? (
        <Empty
          title="No matches yet"
          body={isAdmin ? "Add a match and paste its CricHeroes scorecard link." : "Your admins haven't added a match yet."}
        />
      ) : (
        matches.data.map((m, i) => {
          const published = m.status === "published";
          const stripe = published ? C.primary : C.gold;
          return (
            <Appear key={m.id} i={i}>
              <Tap
                accessibilityRole="button"
                onPress={() => router.push(`/team/${teamId}/match/${m.id}`)}
                style={{ backgroundColor: C.card, borderRadius: R.lg, overflow: "hidden", flexDirection: "row", ...SHADOW }}>
                <View style={{ width: 6, backgroundColor: stripe }} />
                <View style={{ flex: 1, padding: GAP.md, gap: 6 }}>
                  <Row style={{ justifyContent: "space-between" }}>
                    <Row style={{ gap: 6 }}>
                      <Icon name="calendar" size={14} color={C.muted} />
                      <Muted style={{ fontSize: 13 }}>{[day(m.played_at), m.season].filter(Boolean).join(" · ")}</Muted>
                    </Row>
                    {published ? <Badge text="Published" tone="good" /> : <Badge text="Draft" tone="warn" />}
                  </Row>
                  <Row style={{ gap: GAP.sm }}>
                    <Ball size={18} />
                    <Text style={{ flex: 1, fontFamily: F.display, fontSize: 24, color: C.ink }} numberOfLines={1}>
                      {matchTitle(m)}
                    </Text>
                    <Icon name="chevron" size={18} color={C.faint} />
                  </Row>
                  {!m.fetched_at ? (
                    <Text style={{ color: C.warn, fontWeight: "700", fontSize: 13 }}>No scorecard yet</Text>
                  ) : null}
                </View>
              </Tap>
            </Appear>
          );
        })
      )}
    </Screen>
  );
}
