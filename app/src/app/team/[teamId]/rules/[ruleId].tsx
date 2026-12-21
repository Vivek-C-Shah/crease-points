// Edit one rule, or add a new one when ruleId is "new". The whole ruleset is saved as a new version.
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Switch, View } from "react-native";

import { C, GAP } from "@/components/theme";
import { Button, Card, Chip, ErrorBox, Field, Label, Loading, Muted, Notice, Row, Screen, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction } from "@/lib/mutate";
import { keys, useRules, useTeam } from "@/lib/queries";
import { ALL_METRICS, CATEGORIES, KINDS, METRIC_LABELS, OPS, PER_UNIT_METRICS, newRuleId } from "@/lib/rules";
import type { Rule, Ruleset } from "@/lib/schemas";

type Kind = Rule["kind"];
type Form = {
  kind: Kind;
  label: string;
  points: string;
  metric: string;
  op: string;
  value: string;
  slabs: { min: string; points: string }[];
  mode: "highest" | "cumulative";
  category: string;
  enabled: boolean;
};

const blank: Form = {
  kind: "manual",
  label: "",
  points: "",
  metric: "",
  op: ">=",
  value: "",
  slabs: [{ min: "", points: "" }],
  mode: "highest",
  category: "",
  enabled: true,
};

function toForm(r: Rule): Form {
  return {
    kind: r.kind,
    label: r.label,
    points: r.points !== undefined ? String(r.points) : "",
    metric: r.metric ?? "",
    op: r.op ?? ">=",
    value: typeof r.value === "number" ? String(r.value) : "",
    slabs: (r.slabs ?? []).map((s) => ({ min: String(s.min), points: String(s.points) })),
    mode: r.mode === "cumulative" ? "cumulative" : "highest",
    category: r.category ?? "",
    enabled: r.enabled !== false,
  };
}

const isNum = (s: string) => s.trim() !== "" && !Number.isNaN(Number(s));

export default function RuleEditor() {
  const { teamId } = useTeam();
  const rules = useRules(teamId);
  if (rules.isPending) return <Loading />;
  if (rules.error) return <Screen><ErrorBox error={rules.error} onRetry={rules.refetch} /></Screen>;
  return <RuleForm ruleset={rules.data} />;
}

function RuleForm({ ruleset }: { ruleset: Ruleset }) {
  const { ruleId } = useLocalSearchParams<{ ruleId: string }>();
  const isNew = ruleId === "new";
  const router = useRouter();
  const { teamId } = useTeam();
  const existing = ruleset.rules.rules.find((r) => r.id === ruleId);
  const [form, setForm] = useState<Form>(() => (existing ? toForm(existing) : blank));

  const invalidate = [keys.rules(teamId), keys.ruleVersions(teamId), ["match"], ["team", teamId, "dashboard"]];
  const save = useAction((list: Rule[]) => api.saveRules(teamId, { ...ruleset.rules, rules: list }), {
    invalidate,
    errorTitle: "Rule not saved",
    onSuccess: () => router.back(),
  });

  if (!isNew && !existing) return <Screen><Notice>This rule no longer exists.</Notice></Screen>;

  const list = ruleset.rules.rules;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const dynamicValue = existing && existing.value !== undefined && typeof existing.value !== "number";
  const metrics = form.kind === "per_unit" ? PER_UNIT_METRICS : ALL_METRICS;

  const problems: string[] = [];
  if (!form.label.trim()) problems.push("Give the rule a name.");
  if (form.kind !== "slab" && !isNum(form.points)) problems.push("Points must be a number.");
  if (form.kind !== "manual" && !form.metric) problems.push("Pick a stat.");
  if (form.kind === "threshold" && !dynamicValue && !isNum(form.value)) problems.push("The comparison needs a number.");
  if (form.kind === "slab" && (!form.slabs.length || form.slabs.some((s) => !isNum(s.min) || !isNum(s.points))))
    problems.push("Every slab needs a number for both fields.");

  function build(): Rule {
    // Start from the existing rule so fields the form doesn't show (when, replaces) are kept.
    const base: Rule = existing
      ? { ...existing }
      : { id: newRuleId(form.label, form.kind, list.map((r) => r.id)), label: "", kind: form.kind };
    const r: Rule = { ...base, label: form.label.trim(), kind: form.kind, enabled: form.enabled };
    if (form.category) r.category = form.category;
    else delete r.category;
    if (form.kind === "slab") {
      r.slabs = form.slabs.map((s) => ({ min: Number(s.min), points: Number(s.points) })).sort((a, b) => a.min - b.min);
      r.mode = form.mode;
      delete r.points;
    } else {
      r.points = Number(form.points);
    }
    if (form.kind !== "manual") r.metric = form.metric;
    if (form.kind === "threshold") {
      r.op = form.op;
      if (!dynamicValue) r.value = Number(form.value);
    }
    return r;
  }

  function submit() {
    const r = build();
    save.mutate(isNew ? [...list, r] : list.map((x) => (x.id === r.id ? r : x)));
  }

  function remove() {
    Alert.alert(`Delete "${existing!.label}"?`, "Draft matches are rescored without it. You can switch a rule off instead.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => save.mutate(list.filter((x) => x.id !== existing!.id)) },
    ]);
  }

  return (
    <>
      <Stack.Screen options={{ title: isNew ? "New rule" : existing!.label }} />
      <Screen>
        {isNew ? (
          <Card style={{ gap: GAP.sm }}>
            <Label>Type</Label>
            {KINDS.map((k) => (
              <Chip key={k.kind} label={k.label} on={form.kind === k.kind} onPress={() => set("kind", k.kind)} />
            ))}
            <Muted>{KINDS.find((k) => k.kind === form.kind)?.help}</Muted>
          </Card>
        ) : null}

        <Field label="Name" value={form.label} onChangeText={(v) => set("label", v)} autoCapitalize="sentences" placeholder="Shown to players" />

        {form.kind !== "manual" ? (
          <Card style={{ gap: GAP.sm }}>
            <Label>Stat</Label>
            <Row style={{ flexWrap: "wrap" }}>
              {metrics.map((m) => (
                <Chip key={m} label={METRIC_LABELS[m] ?? m} on={form.metric === m} onPress={() => set("metric", m)} />
              ))}
            </Row>
          </Card>
        ) : null}

        {form.kind === "threshold" ? (
          <Card style={{ gap: GAP.sm }}>
            <Label>When the stat is</Label>
            <Row style={{ flexWrap: "wrap" }}>
              {OPS.map((o) => (
                <Chip key={o} label={o} on={form.op === o} onPress={() => set("op", o)} />
              ))}
            </Row>
            {dynamicValue ? (
              <Muted>This rule compares against another stat. Change it in the rule JSON if needed.</Muted>
            ) : (
              <Field label="Value" value={form.value} onChangeText={(v) => set("value", v)} keyboardType="decimal-pad" />
            )}
          </Card>
        ) : null}

        {form.kind === "slab" ? (
          <Card style={{ gap: GAP.sm }}>
            <Label>Slabs</Label>
            {form.slabs.map((s, i) => (
              <Row key={i} style={{ alignItems: "flex-end" }}>
                <View style={{ flex: 1 }}>
                  <Field label="From" value={s.min} keyboardType="number-pad"
                    onChangeText={(v) => set("slabs", form.slabs.map((x, j) => (j === i ? { ...x, min: v } : x)))} />
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="Points" value={s.points} keyboardType="numbers-and-punctuation"
                    onChangeText={(v) => set("slabs", form.slabs.map((x, j) => (j === i ? { ...x, points: v } : x)))} />
                </View>
                <Button small kind="ghost" title="Remove" onPress={() => set("slabs", form.slabs.filter((_, j) => j !== i))} />
              </Row>
            ))}
            <Button small kind="secondary" title="Add slab" onPress={() => set("slabs", [...form.slabs, { min: "", points: "" }])} />
            <Row style={{ flexWrap: "wrap" }}>
              <Chip label="Highest slab only" on={form.mode === "highest"} onPress={() => set("mode", "highest")} />
              <Chip label="Every slab reached" on={form.mode === "cumulative"} onPress={() => set("mode", "cumulative")} />
            </Row>
          </Card>
        ) : (
          <Field
            label={form.kind === "manual" ? "Points each time" : form.kind === "per_unit" ? "Points per unit" : "Points"}
            value={form.points}
            onChangeText={(v) => set("points", v)}
            keyboardType="numbers-and-punctuation"
            hint="Use a minus sign for penalties, e.g. -5."
          />
        )}

        <Card style={{ gap: GAP.sm }}>
          <Label>Dashboard group</Label>
          <Row style={{ flexWrap: "wrap" }}>
            <Chip label="Automatic" on={!form.category} onPress={() => set("category", "")} />
            {CATEGORIES.map((c) => (
              <Chip key={c} label={c[0].toUpperCase() + c.slice(1)} on={form.category === c} onPress={() => set("category", c)} />
            ))}
          </Row>
        </Card>

        <Row style={{ justifyContent: "space-between" }}>
          <Txt>Rule is on</Txt>
          <Switch value={form.enabled} onValueChange={(v) => set("enabled", v)} trackColor={{ true: C.primary }} />
        </Row>

        {existing?.when?.length ? <Muted>Also applies only when: {existing.when.map((w) => `${METRIC_LABELS[w.metric] ?? w.metric} ${w.op} ${String(w.value)}`).join(", ")}</Muted> : null}
        {problems.length ? <Notice>{problems[0]}</Notice> : null}
        <Button title={isNew ? "Add rule" : "Save rule"} onPress={submit} loading={save.isPending} disabled={problems.length > 0} />
        {!isNew ? <Button kind="danger" title="Delete rule" onPress={remove} disabled={save.isPending} /> : null}
      </Screen>
    </>
  );
}
