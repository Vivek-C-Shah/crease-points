// One icon set everywhere: SF Symbols on iOS, Material Symbols on Android and web (via expo-symbols).
import { SymbolView } from "expo-symbols";
import type { ColorValue, StyleProp, ViewStyle } from "react-native";

const ICONS = {
  home: { ios: "house.fill", android: "home", web: "home" },
  ranking: { ios: "trophy.fill", android: "emoji_events", web: "emoji_events" },
  matches: { ios: "figure.cricket", android: "sports_cricket", web: "sports_cricket" },
  squad: { ios: "person.3.fill", android: "groups", web: "groups" },
  more: { ios: "square.grid.2x2.fill", android: "apps", web: "apps" },
  add: { ios: "plus", android: "add", web: "add" },
  chevron: { ios: "chevron.right", android: "chevron_right", web: "chevron_right" },
  share: { ios: "square.and.arrow.up", android: "share", web: "share" },
  copy: { ios: "doc.on.doc", android: "content_copy", web: "content_copy" },
  person: { ios: "person.crop.circle.fill", android: "account_circle", web: "account_circle" },
  settings: { ios: "gearshape.fill", android: "settings", web: "settings" },
  rules: { ios: "list.bullet.clipboard.fill", android: "rule", web: "rule" },
  invite: { ios: "paperplane.fill", android: "send", web: "send" },
  star: { ios: "star.fill", android: "star", web: "star" },
  bolt: { ios: "bolt.fill", android: "bolt", web: "bolt" },
  flame: { ios: "flame.fill", android: "local_fire_department", web: "local_fire_department" },
  chart: { ios: "chart.bar.fill", android: "bar_chart", web: "bar_chart" },
  calendar: { ios: "calendar", android: "calendar_month", web: "calendar_month" },
  back: { ios: "arrow.left.arrow.right", android: "swap_horiz", web: "swap_horiz" },
  whatsapp: { ios: "message.fill", android: "chat", web: "chat" },
  refresh: { ios: "arrow.clockwise", android: "refresh", web: "refresh" },
  edit: { ios: "pencil", android: "edit", web: "edit" },
  sheet: { ios: "tablecells.fill", android: "table_view", web: "table_view" },
  check: { ios: "checkmark.seal.fill", android: "verified", web: "verified" },
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  size = 22,
  color,
  style,
}: {
  name: IconName;
  size?: number;
  color: ColorValue;
  style?: StyleProp<ViewStyle>;
}) {
  // The ICONS table only holds names that exist in both sets; the cast keeps the SF Symbol type list out of it.
  return <SymbolView name={ICONS[name] as never} size={size} tintColor={color} style={style} />;
}
