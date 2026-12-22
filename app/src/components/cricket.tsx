// Code-native cricket motion: a bouncing, spinning ball for loading and a ball knocking the
// stumps for empty states. Built from Views so it runs in Expo Go with no image assets.
import { useEffect, type ReactNode } from "react";
import { Pressable, View, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  FadeInDown,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  Extrapolation,
} from "react-native-reanimated";

import { C } from "./theme";

const clamp = Extrapolation.CLAMP;

/** A red leather ball with a curved white seam. */
export function Ball({ size = 28 }: { size?: number }) {
  const seam = Math.max(1.5, size / 18);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: C.red,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
      }}>
      {/* Two offset rings clipped by the ball read as the curved seam. */}
      <View style={{ position: "absolute", width: size, height: size * 1.4, borderRadius: size, borderWidth: seam, borderColor: "#FFE9E0", left: -size * 0.62, borderStyle: "dashed" }} />
      <View style={{ position: "absolute", width: size, height: size * 1.4, borderRadius: size, borderWidth: seam, borderColor: "#FFE9E0", right: -size * 0.62, borderStyle: "dashed" }} />
      {/* Shine */}
      <View style={{ position: "absolute", top: size * 0.14, left: size * 0.2, width: size * 0.26, height: size * 0.16, borderRadius: size, backgroundColor: "rgba(255,255,255,0.45)" }} />
    </View>
  );
}

/** Loading indicator: the ball bounces on the pitch and spins. */
export function BallLoader({ size = 30, label }: { size?: number; label?: ReactNode }) {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  const spin = useSharedValue(0);

  useEffect(() => {
    if (reduce) return;
    t.set(withRepeat(withTiming(1, { duration: 520, easing: Easing.out(Easing.quad) }), -1, true));
    spin.set(withRepeat(withTiming(1, { duration: 900, easing: Easing.linear }), -1, false));
  }, [reduce, t, spin]);

  const ball = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(t.value, [0, 1], [0, -size * 1.4]) }, { rotate: `${spin.value * 360}deg` }],
  }));
  const shadow = useAnimatedStyle(() => ({
    transform: [{ scaleX: interpolate(t.value, [0, 1], [1, 0.5]) }],
    opacity: interpolate(t.value, [0, 1], [0.35, 0.12]),
  }));

  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Loading" style={{ alignItems: "center", gap: 6, paddingTop: size * 1.4 }}>
      <Animated.View style={ball}>
        <Ball size={size} />
      </Animated.View>
      <Animated.View style={[{ width: size, height: size / 5, borderRadius: size, backgroundColor: C.navy }, shadow]} />
      {label}
    </View>
  );
}

function Stump({ h }: { h: number }) {
  return <View style={{ width: h / 9, height: h, borderRadius: h / 18, backgroundColor: "#E9C27D", borderWidth: 1.5, borderColor: "#9A6A2A" }} />;
}

function bailStyle(t: number, height: number, dir: number) {
  "worklet";
  return {
    opacity: interpolate(t, [0, 0.06, 0.85, 1], [0, 1, 1, 0], clamp),
    transform: [
      { translateX: interpolate(t, [0.42, 0.8], [0, dir * height * 0.5], clamp) },
      { translateY: interpolate(t, [0.42, 0.58, 0.8], [0, -height * 0.55, -height * 0.05], clamp) },
      { rotate: `${interpolate(t, [0.42, 0.8], [0, dir * 260], clamp)}deg` },
    ],
  };
}

/** The ball rolls in, hits the stumps and the bails fly. Loops gently. */
export function StumpsHit({ height = 64 }: { height?: number }) {
  const reduce = useReducedMotion();
  const t = useSharedValue(reduce ? 0.3 : 0);
  const gap = height / 7;
  const w = (height / 9) * 3 + gap * 2;

  useEffect(() => {
    if (reduce) return;
    t.set(withRepeat(withTiming(1, { duration: 2800, easing: Easing.linear }), -1, false));
  }, [reduce, t]);

  const ball = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [0, 0.06, 0.85, 1], [0, 1, 1, 0], clamp),
    transform: [
      { translateX: interpolate(t.value, [0, 0.42, 0.55], [-height * 1.3, 0, -height * 0.25], clamp) },
      { translateY: interpolate(t.value, [0, 0.15, 0.3, 0.42], [-height * 0.2, 0, -height * 0.18, 0], clamp) },
      { rotate: `${t.value * 900}deg` },
    ],
  }));
  const leftBail = useAnimatedStyle(() => bailStyle(t.value, height, -1));
  const rightBail = useAnimatedStyle(() => bailStyle(t.value, height, 1));
  const middle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${interpolate(t.value, [0.42, 0.5, 0.62, 0.9], [0, 10, 6, 6], clamp)}deg` }],
  }));

  return (
    <View style={{ width: w + height * 1.8, height: height * 1.7, alignItems: "flex-end", justifyContent: "flex-end", paddingRight: height * 0.3 }} accessible={false}>
      <View style={{ width: w, height, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" }}>
        <Stump h={height} />
        <Animated.View style={[middle, { transformOrigin: "bottom" }]}>
          <Stump h={height} />
        </Animated.View>
        <Stump h={height} />
        <Animated.View style={[{ position: "absolute", top: -height / 12, left: 0, width: w / 2, height: height / 12, borderRadius: 4, backgroundColor: "#C98F3E" }, leftBail]} />
        <Animated.View style={[{ position: "absolute", top: -height / 12, right: 0, width: w / 2, height: height / 12, borderRadius: 4, backgroundColor: "#C98F3E" }, rightBail]} />
      </View>
      <Animated.View style={[{ position: "absolute", bottom: 0, right: height * 0.3 + w }, ball]}>
        <Ball size={height / 3.2} />
      </Animated.View>
      <View style={{ position: "absolute", bottom: -3, left: 0, right: 0, height: 3, borderRadius: 2, backgroundColor: C.line }} />
    </View>
  );
}

/** Gently bobbing wrapper, e.g. for the trophy above first place. */
export function Bob({ children, distance = 4 }: { children: ReactNode; distance?: number }) {
  const reduce = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    y.set(withRepeat(withSequence(withTiming(-distance, { duration: 700 }), withTiming(0, { duration: 700 })), -1, false));
  }, [reduce, y, distance]);
  const st = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={st}>{children}</Animated.View>;
}

/** List rows fade up one after another. */
export function Appear({ i = 0, children, style }: { i?: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Animated.View entering={FadeInDown.delay(Math.min(i, 12) * 35).springify().damping(18)} style={style}>
      {children}
    </Animated.View>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Pressable that squeezes slightly under the finger. */
export function Tap({ style, children, scaleTo = 0.97, ...props }: PressableProps & { style?: StyleProp<ViewStyle>; scaleTo?: number; children: ReactNode }) {
  const s = useSharedValue(1);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <AnimatedPressable
      {...props}
      onPressIn={(e) => {
        s.set(withSpring(scaleTo, { damping: 20, stiffness: 400 }));
        props.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        s.set(withSpring(1, { damping: 14, stiffness: 300 }));
        props.onPressOut?.(e);
      }}
      style={[style, st]}>
      {children}
    </AnimatedPressable>
  );
}

/** A bar that springs up to its height, for the podium. */
export function GrowBar({ height, delay = 0, style, children }: { height: number; delay?: number; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const reduce = useReducedMotion();
  const h = useSharedValue(reduce ? height : 0);
  useEffect(() => {
    const id = setTimeout(() => {
      h.set(reduce ? height : withSpring(height, { damping: 14, stiffness: 120 }));
    }, delay);
    return () => clearTimeout(id);
  }, [height, delay, reduce, h]);
  const st = useAnimatedStyle(() => ({ height: h.value }));
  return <Animated.View style={[style, st, { overflow: "hidden" }]}>{children}</Animated.View>;
}
