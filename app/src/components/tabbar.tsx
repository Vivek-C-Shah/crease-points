// Floating scoreboard tab bar: navy pill, real icons with labels, a green highlight that
// springs to the active tab, and a light haptic tap.
import * as Haptics from "expo-haptics";
import type { Tabs } from "expo-router";
import { useEffect, useState, type ComponentProps } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";

import { Icon, type IconName } from "./icon";
import { C, F } from "./theme";

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const ICON_FOR: Record<string, IconName> = {
  index: "home",
  ranking: "ranking",
  matches: "matches",
  squad: "squad",
  more: "more",
};

export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const [width, setWidth] = useState(0);
  const count = state.routes.length;
  const item = width / Math.max(1, count);
  const x = useSharedValue(0);

  useEffect(() => {
    x.set(withSpring(state.index * item, { damping: 18, stiffness: 180, mass: 0.8 }));
  }, [state.index, item, x]);

  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View style={{ backgroundColor: C.bg, paddingHorizontal: 12, paddingTop: 6, paddingBottom: Math.max(insets.bottom, 10) }}>
      <View
        role="tablist"
        onLayout={(e) => setWidth(e.nativeEvent.layout.width - 12)}
        style={{
          flexDirection: "row",
          backgroundColor: C.navy,
          borderRadius: 30,
          padding: 6,
          shadowColor: C.navy,
          shadowOpacity: 0.3,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 8 },
          elevation: 10,
        }}>
        {width > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[{ position: "absolute", top: 6, bottom: 6, left: 6, width: item, padding: 0 }, pill]}>
            <View style={{ flex: 1, marginHorizontal: 3, borderRadius: 24, backgroundColor: C.primary }} />
            <View style={{ position: "absolute", top: 5, alignSelf: "center", width: 18, height: 3, borderRadius: 2, backgroundColor: C.gold }} />
          </Animated.View>
        ) : null}
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const focused = index === state.index;
          const label = typeof options.tabBarLabel === "string" ? options.tabBarLabel : (options.title ?? route.name);
          const color = focused ? "#FFFFFF" : C.navySoft;
          const onPress = () => {
            if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
            const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };
          return (
            <Pressable
              key={route.key}
              role="tab"
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={label}
              onPress={onPress}
              onLongPress={() => emitter.emit({ type: "tabLongPress", target: route.key })}
              style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 8, gap: 2 }}>
              <Icon name={ICON_FOR[route.name] ?? "more"} size={23} color={color} />
              <Text numberOfLines={1} style={{ color, fontFamily: F.displayBold, fontSize: 13, letterSpacing: 0.4 }}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
