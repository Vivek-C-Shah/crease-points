import { useRouter } from "expo-router";
import { Alert, Pressable, Switch, View } from "react-native";

import { C, GAP } from "@/components/theme";
import { Button, Card, Divider, ErrorBox, H2, Loading, Muted, Row, Screen, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { day } from "@/lib/format";
import { useAction } from "@/lib/mutate";
import { keys, useRules, useTeam } from "@/lib/queries";
import { CATEGORIES, categoryOf, describe } from "@/lib/rules";
import type { Rule, Ruleset } from "@/lib/schemas";

const TITLES: Record<string, string> = { batting: "Batting", bowling: "Bowling", fielding: "Fielding", other: "Other" };

export default function RulesScreen() {
  const { teamId, isAdmin } = useTeam();
  const rules = useRules(teamId);
  if (rules.isPending) return <Loading />;
  if (rules.error) return <Screen><ErrorBox error={rules.error} onRetry={rules.refetch} /></Screen>;
  return <RulesList teamId={teamId} isAdmin={isAdmin} ruleset={rules.data} refreshing={rules.isRefetching} onRefresh={rules.refetch} />;
}

function RulesList({ teamId, isAdmin, ruleset, refreshing, onRefresh }: {
  teamId: string;
  isAdmin: boolean;
  ruleset: Ruleset;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const router = useRouter();
  const invalidate = [keys.rules(teamId), keys.ruleVersions(teamId), ["match"], ["team", teamId, "dashboard"]];
  const save = useAction((list: Rule[]) => api.saveRules(teamId, { ...ruleset.rules, rules: list }), {
    invalidate,
    errorTitle: "Rule not saved",
  });
  const reset = useAction(() => api.resetRules(teamId), { invalidate });

  const list = ruleset.rules.rules;

  const toggle = (id: string, on: boolean) => save.mutate(list.map((r) => (r.id === id ? { ...r, enabled: on } : r)));

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh}>
      <Muted>
        Version {ruleset.version}, saved {day(ruleset.created_at)}. Changes rescore draft matches straight away.
        Published matches keep their rules until an admin rescores them.
      </Muted>
      {isAdmin ? <Button title="Add a rule" onPress={() => router.push(`/team/${teamId}/rules/new`)} /> : null}

      {CATEGORIES.map((cat) => {
        const items = list.filter((r) => categoryOf(r) === cat);
        if (!items.length) return null;
        return (
          <View key={cat} style={{ gap: GAP.sm }}>
            <Row>
              <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: C.cat[cat] }} />
              <H2>{TITLES[cat]}</H2>
            </Row>
            <Card style={{ padding: 0, overflow: "hidden" }}>
              {items.map((r, i) => {
                const on = r.enabled !== false;
                return (
                  <View key={r.id}>
                    {i > 0 ? <Divider /> : null}
                    <Pressable
                      disabled={!isAdmin}
                      onPress={() => router.push(`/team/${teamId}/rules/${r.id}`)}
                      style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", padding: GAP.lg, gap: GAP.md }, pressed && { backgroundColor: C.bg }]}>
                      <View style={{ flex: 1, gap: 2, opacity: on ? 1 : 0.5 }}>
                        <Txt style={{ fontWeight: "600" }}>{r.label}</Txt>
                        <Muted>{describe(r)}</Muted>
                      </View>
                      {isAdmin ? (
                        <Switch
                          value={on}
                          disabled={save.isPending}
                          onValueChange={(v) => toggle(r.id, v)}
                          trackColor={{ true: C.primary }}
                          accessibilityLabel={`${r.label} on`}
                        />
                      ) : !on ? (
                        <Muted>Off</Muted>
                      ) : null}
                    </Pressable>
                  </View>
                );
              })}
            </Card>
          </View>
        );
      })}

      {isAdmin ? (
        <Button
          kind="ghost"
          title="Reset to default rules"
          loading={reset.isPending}
          onPress={() =>
            Alert.alert("Reset all rules?", "Saves the default rules as a new version. Custom rules are removed.", [
              { text: "Cancel", style: "cancel" },
              { text: "Reset", style: "destructive", onPress: () => reset.mutate(undefined) },
            ])
          }
        />
      ) : null}
    </Screen>
  );
}
