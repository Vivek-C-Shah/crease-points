import { LinearGradient } from "expo-linear-gradient";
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

import { BallLoader, StumpsHit, Tap } from "./cricket";
import { Icon, type IconName } from "./icon";
import { C, F, GAP, HERO, R, SHADOW, swatchFor } from "./theme";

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
      contentContainerStyle={[padded && { padding: GAP.lg, gap: GAP.md }, { paddingBottom: 40 }]}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={C.red} colors={[C.red, C.primary, C.sky]} />
        ) : undefined
      }>
      {children}
    </ScrollView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

/** Navy-to-green scoreboard panel for the key numbers on a screen. */
export function Hero({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <LinearGradient colors={HERO} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.hero, style]}>
      {/* Mowing stripes, like a pitch */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { flexDirection: "row", opacity: 0.07 }]}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <View key={i} style={{ flex: 1, backgroundColor: i % 2 ? "#FFFFFF" : "transparent" }} />
        ))}
      </View>
      {children}
    </LinearGradient>
  );
}

type TxtProps = { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number };
export const H1 = (p: TxtProps) => <Text {...p} style={[s.h1, p.style]} />;
export const H2 = (p: TxtProps) => <Text {...p} style={[s.h2, p.style]} />;
export const Txt = (p: TxtProps) => <Text {...p} style={[s.txt, p.style]} />;
export const Muted = (p: TxtProps) => <Text {...p} style={[s.muted, p.style]} />;
export const Label = (p: TxtProps) => <Text {...p} style={[s.label, p.style]} />;

export function Points({ value, size = 15, signed = true, color }: { value: number; size?: number; signed?: boolean; color?: string }) {
  const tone = color ?? (value > 0 ? C.plus : value < 0 ? C.minus : C.muted);
  const n = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return (
    <Text style={{ color: tone, fontSize: Math.round(size * 1.25), fontFamily: F.display, fontVariant: ["tabular-nums"] }}>
      {signed && value > 0 ? `+${n}` : n}
    </Text>
  );
}

/** Coloured circle with initials; the colour is stable per name. */
export function Avatar({ name, size = 40, ring }: { name: string; size?: number; ring?: string }) {
  const initials = name
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: swatchFor(name),
        alignItems: "center",
        justifyContent: "center",
        borderWidth: ring ? 3 : 0,
        borderColor: ring,
      }}>
      <Text style={{ color: "#FFFFFF", fontFamily: F.display, fontSize: Math.round(size * 0.42) }}>{initials || "?"}</Text>
    </View>
  );
}

type ButtonKind = "primary" | "secondary" | "danger" | "ghost" | "navy";
export function Button({
  title,
  onPress,
  kind = "primary",
  loading,
  disabled,
  small,
  icon,
  style,
}: {
  title: string;
  onPress: () => void;
  kind?: ButtonKind;
  loading?: boolean;
  disabled?: boolean;
  small?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  const off = disabled || loading;
  const bg = { primary: C.primary, secondary: C.primarySoft, danger: C.minusSoft, ghost: "transparent", navy: C.navy }[kind];
  const fg = { primary: C.primaryInk, secondary: C.primary, danger: C.minus, ghost: C.primary, navy: "#FFFFFF" }[kind];
  return (
    <Tap
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      onPress={onPress}
      disabled={off}
      style={[
        s.btn,
        small && s.btnSmall,
        { backgroundColor: bg, opacity: off ? 0.5 : 1 },
        (kind === "primary" || kind === "navy") && !off ? s.btnLift : null,
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {icon ? <Icon name={icon} size={small ? 16 : 20} color={fg} /> : null}
          <Text style={{ color: fg, fontWeight: "700", fontSize: small ? 14 : 16 }}>{title}</Text>
        </View>
      )}
    </Tap>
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

export function Badge({ text, tone = "neutral" }: { text: string; tone?: "neutral" | "good" | "warn" | "bad" | "info" }) {
  const map = {
    neutral: ["#F1EADC", C.muted],
    good: [C.primarySoft, C.primary],
    warn: [C.warnSoft, C.warn],
    bad: [C.minusSoft, C.minus],
    info: [C.skySoft, C.sky],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
      <Text style={{ color: fg, fontSize: 12, fontWeight: "700" }}>{text}</Text>
    </View>
  );
}

export function ListItem({
  title,
  subtitle,
  right,
  left,
  onPress,
}: {
  title: string;
  subtitle?: string | null;
  right?: ReactNode;
  left?: ReactNode;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      style={({ pressed }) => [s.item, pressed && { backgroundColor: "#FBF3E4" }]}>
      {left}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.itemTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? <Muted numberOfLines={2}>{subtitle}</Muted> : null}
      </View>
      {right}
      {onPress ? <Icon name="chevron" size={18} color={C.faint} /> : null}
    </Pressable>
  );
}

export function Divider() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: C.line, marginHorizontal: GAP.lg }} />;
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
  const btn = (txt: string, next: number, a11y: string, tone: string, bg: string) => {
    const off = disabled || next < min || next > max;
    return (
      <Tap
        accessibilityRole="button"
        accessibilityLabel={`${a11y} ${label}`}
        hitSlop={6}
        scaleTo={0.85}
        disabled={off}
        onPress={() => onChange(next)}
        style={[s.stepBtn, { backgroundColor: bg }, off && { opacity: 0.35 }]}>
        <Text style={{ fontSize: 20, fontWeight: "800", color: tone }}>{txt}</Text>
      </Tap>
    );
  };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      {btn("−", value - 1, "Decrease", C.minus, C.minusSoft)}
      <Text style={[s.stepVal, value > 0 && { color: C.ink }]} accessibilityLabel={`${label}: ${value}`}>
        {value}
      </Text>
      {btn("+", value + 1, "Increase", C.primary, C.primarySoft)}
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
            <Text style={{ fontWeight: "700", color: on ? "#FFFFFF" : C.muted, fontSize: 14 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({ label, on, onPress, color = C.navy }: { label: string; on: boolean; onPress: () => void; color?: string }) {
  return (
    <Tap
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      scaleTo={0.94}
      style={[s.chip, on && { backgroundColor: color, borderColor: color }]}>
      <Text style={{ color: on ? "#FFFFFF" : C.ink, fontWeight: "700", fontSize: 14 }}>{label}</Text>
    </Tap>
  );
}

export function Loading({ label }: { label?: string }) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 40, backgroundColor: C.bg }}>
      <BallLoader label={label ? <Muted>{label}</Muted> : undefined} />
    </View>
  );
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : "Something went wrong";
  return (
    <Card style={{ borderLeftWidth: 5, borderLeftColor: C.minus, gap: GAP.sm }}>
      <Text style={{ fontFamily: F.display, fontSize: 20, color: C.minus }}>Howzat? Something went wrong</Text>
      <Txt>{msg}</Txt>
      {onRetry ? <Button small kind="secondary" icon="refresh" title="Try again" onPress={onRetry} /> : null}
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
    <View style={{ backgroundColor: bg, borderRadius: R.md, padding: GAP.md, gap: GAP.xs, borderLeftWidth: 4, borderLeftColor: fg }}>
      {isTextOnly(children) ? <Text style={{ color: fg, fontWeight: "600" }}>{children}</Text> : children}
    </View>
  );
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <Card style={{ alignItems: "center", gap: GAP.sm, paddingVertical: GAP.xl }}>
      <StumpsHit height={56} />
      <H2 style={{ textAlign: "center" }}>{title}</H2>
      {body ? <Muted style={{ textAlign: "center" }}>{body}</Muted> : null}
      {action}
    </Card>
  );
}

/** Section heading with a coloured tick, e.g. "Leaderboard". */
export function Section({ title, color = C.red, right }: { title: string; color?: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: GAP.sm, marginTop: GAP.sm }}>
      <View style={{ width: 5, height: 20, borderRadius: 3, backgroundColor: color }} />
      <Text style={[s.h2, { flex: 1 }]}>{title}</Text>
      {right}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: C.card,
    borderRadius: R.lg,
    padding: GAP.lg,
    ...SHADOW,
  },
  hero: { borderRadius: R.lg, padding: GAP.lg, overflow: "hidden", gap: GAP.md },
  h1: { fontSize: 34, fontFamily: F.display, color: C.ink, letterSpacing: 0.2 },
  h2: { fontSize: 22, fontFamily: F.display, color: C.ink, letterSpacing: 0.3 },
  txt: { fontSize: 15, color: C.ink, lineHeight: 21 },
  muted: { fontSize: 14, color: C.muted, lineHeight: 19 },
  label: { fontSize: 12, fontWeight: "800", color: C.muted, textTransform: "uppercase", letterSpacing: 0.8 },
  btn: { minHeight: 50, borderRadius: 999, alignItems: "center", justifyContent: "center", paddingHorizontal: GAP.xl },
  btnSmall: { minHeight: 38, paddingHorizontal: GAP.lg },
  btnLift: { shadowColor: C.navy, shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  input: {
    backgroundColor: C.card,
    borderWidth: 1.5,
    borderColor: C.line,
    borderRadius: R.md,
    paddingHorizontal: GAP.md,
    paddingVertical: 13,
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
    minHeight: 60,
  },
  itemTitle: { fontSize: 16, fontWeight: "700", color: C.ink },
  stepBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  stepVal: { minWidth: 24, textAlign: "center", fontSize: 22, fontFamily: F.display, color: C.faint, fontVariant: ["tabular-nums"] },
  seg: { flexDirection: "row", backgroundColor: "#F1EADC", borderRadius: 999, padding: 4 },
  segItem: { flex: 1, paddingVertical: 9, alignItems: "center", borderRadius: 999 },
  segOn: { backgroundColor: C.navy },
  chip: {
    borderWidth: 1.5,
    borderColor: C.line,
    backgroundColor: C.card,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
});
