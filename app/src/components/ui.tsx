import { Children, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";

import { C, GAP, R } from "./theme";

export function Screen({
  children,
  refreshing,
  onRefresh,
  padded = true,
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  padded?: boolean;
}) {
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={[padded && { padding: GAP.lg, gap: GAP.md }, { paddingBottom: 48 }]}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={C.primary} /> : undefined
      }>
      {children}
    </ScrollView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

type TxtProps = { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number };
export const H1 = (p: TxtProps) => <Text {...p} style={[s.h1, p.style]} />;
export const H2 = (p: TxtProps) => <Text {...p} style={[s.h2, p.style]} />;
export const Txt = (p: TxtProps) => <Text {...p} style={[s.txt, p.style]} />;
export const Muted = (p: TxtProps) => <Text {...p} style={[s.muted, p.style]} />;
export const Label = (p: TxtProps) => <Text {...p} style={[s.label, p.style]} />;

export function Points({ value, size = 15, signed = true }: { value: number; size?: number; signed?: boolean }) {
  const color = value > 0 ? C.plus : value < 0 ? C.minus : C.muted;
  const n = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return (
    <Text style={{ color, fontSize: size, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
      {signed && value > 0 ? `+${n}` : n}
    </Text>
  );
}

type ButtonKind = "primary" | "secondary" | "danger" | "ghost";
export function Button({
  title,
  onPress,
  kind = "primary",
  loading,
  disabled,
  small,
  style,
}: {
  title: string;
  onPress: () => void;
  kind?: ButtonKind;
  loading?: boolean;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const off = disabled || loading;
  const bg = { primary: C.primary, secondary: C.primarySoft, danger: C.minusSoft, ghost: "transparent" }[kind];
  const fg = { primary: C.primaryInk, secondary: C.primary, danger: C.minus, ghost: C.primary }[kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        s.btn,
        small && s.btnSmall,
        { backgroundColor: bg, opacity: off ? 0.5 : pressed ? 0.85 : 1 },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Text style={{ color: fg, fontWeight: "600", fontSize: small ? 14 : 16 }}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Field({ label, hint, error, ...props }: TextInputProps & { label: string; hint?: string; error?: string }) {
  return (
    <View style={{ gap: GAP.xs }}>
      <Label>{label}</Label>
      <TextInput
        placeholderTextColor={C.faint}
        {...props}
        style={[s.input, props.multiline && { minHeight: 96, textAlignVertical: "top" }, props.style]}
      />
      {error ? <Text style={{ color: C.minus, fontSize: 13 }}>{error}</Text> : hint ? <Muted>{hint}</Muted> : null}
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: "row", alignItems: "center", gap: GAP.sm }, style]}>{children}</View>;
}

export function Badge({ text, tone = "neutral" }: { text: string; tone?: "neutral" | "good" | "warn" | "bad" }) {
  const map = {
    neutral: [C.line, C.muted],
    good: [C.primarySoft, C.primary],
    warn: [C.warnSoft, C.warn],
    bad: [C.minusSoft, C.minus],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
      <Text style={{ color: fg, fontSize: 12, fontWeight: "600" }}>{text}</Text>
    </View>
  );
}

export function ListItem({
  title,
  subtitle,
  right,
  onPress,
}: {
  title: string;
  subtitle?: string | null;
  right?: ReactNode;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      style={({ pressed }) => [s.item, pressed && { backgroundColor: C.bg }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.itemTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? <Muted numberOfLines={2}>{subtitle}</Muted> : null}
      </View>
      {right}
      {onPress ? <Text style={{ color: C.faint, fontSize: 18 }}>›</Text> : null}
    </Pressable>
  );
}

export function Divider() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: C.line }} />;
}

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 20,
  disabled,
  label,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  disabled?: boolean;
  label: string;
}) {
  const btn = (txt: string, next: number, a11y: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${a11y} ${label}`}
      hitSlop={6}
      disabled={disabled || next < min || next > max}
      onPress={() => onChange(next)}
      style={({ pressed }) => [s.stepBtn, (disabled || next < min || next > max) && { opacity: 0.35 }, pressed && { opacity: 0.6 }]}>
      <Text style={{ fontSize: 18, fontWeight: "700", color: C.primary }}>{txt}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      {btn("−", value - 1, "Decrease")}
      <Text style={[s.stepVal, value > 0 && { color: C.ink }]} accessibilityLabel={`${label}: ${value}`}>
        {value}
      </Text>
      {btn("+", value + 1, "Increase")}
    </View>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={s.seg}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={[s.segItem, on && s.segOn]}>
            <Text style={{ fontWeight: "600", color: on ? C.ink : C.muted, fontSize: 14 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[s.chip, on && { backgroundColor: C.primary, borderColor: C.primary }]}>
      <Text style={{ color: on ? C.primaryInk : C.ink, fontWeight: "600", fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export function Loading() {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 48, backgroundColor: C.bg }}>
      <ActivityIndicator color={C.primary} size="large" />
    </View>
  );
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : "Something went wrong";
  return (
    <Card style={{ borderColor: C.minusSoft, gap: GAP.sm }}>
      <Txt style={{ color: C.minus }}>{msg}</Txt>
      {onRetry ? <Button small kind="secondary" title="Try again" onPress={onRetry} /> : null}
    </Card>
  );
}

/** Strings and numbers (e.g. "Code: {code}") must sit inside <Text> in React Native. */
function isTextOnly(children: ReactNode): boolean {
  return Children.toArray(children).every((c) => typeof c === "string" || typeof c === "number");
}

export function Notice({ children, tone = "warn" }: { children: ReactNode; tone?: "warn" | "good" | "bad" }) {
  const bg = { warn: C.warnSoft, good: C.primarySoft, bad: C.minusSoft }[tone];
  const fg = { warn: C.warn, good: C.primary, bad: C.minus }[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: R.md, padding: GAP.md, gap: GAP.xs }}>
      {isTextOnly(children) ? <Text style={{ color: fg }}>{children}</Text> : children}
    </View>
  );
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <Card style={{ alignItems: "center", gap: GAP.sm, paddingVertical: GAP.xl }}>
      <H2>{title}</H2>
      {body ? <Muted style={{ textAlign: "center" }}>{body}</Muted> : null}
      {action}
    </Card>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: C.card,
    borderRadius: R.lg,
    padding: GAP.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.line,
  },
  h1: { fontSize: 26, fontWeight: "800", color: C.ink, letterSpacing: -0.3 },
  h2: { fontSize: 18, fontWeight: "700", color: C.ink },
  txt: { fontSize: 15, color: C.ink, lineHeight: 21 },
  muted: { fontSize: 14, color: C.muted, lineHeight: 19 },
  label: { fontSize: 13, fontWeight: "600", color: C.muted, textTransform: "uppercase", letterSpacing: 0.4 },
  btn: { minHeight: 48, borderRadius: R.md, alignItems: "center", justifyContent: "center", paddingHorizontal: GAP.lg },
  btnSmall: { minHeight: 36, paddingHorizontal: GAP.md, borderRadius: R.sm },
  input: {
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.md,
    paddingHorizontal: GAP.md,
    paddingVertical: 12,
    fontSize: 16,
    color: C.ink,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: GAP.md,
    paddingVertical: GAP.md,
    paddingHorizontal: GAP.lg,
    backgroundColor: C.card,
    minHeight: 56,
  },
  itemTitle: { fontSize: 16, fontWeight: "600", color: C.ink },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: C.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  stepVal: { minWidth: 22, textAlign: "center", fontSize: 16, fontWeight: "700", color: C.faint, fontVariant: ["tabular-nums"] },
  seg: { flexDirection: "row", backgroundColor: C.line, borderRadius: R.md, padding: 3 },
  segItem: { flex: 1, paddingVertical: 8, alignItems: "center", borderRadius: R.sm },
  segOn: { backgroundColor: C.card },
  chip: {
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.card,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
});
