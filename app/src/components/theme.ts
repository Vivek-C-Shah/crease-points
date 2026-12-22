// Cricket palette: pitch green, red ball, scoreboard navy, trophy gold on cream "whites".
// Locked in .tastemaker/style-lock.md (contrast checked). Change colours here, not in screens.
export const C = {
  bg: "#FFF7EA",
  card: "#FFFFFF",
  ink: "#10204A",
  muted: "#5B6584",
  faint: "#8C93AB",
  line: "#EFE4D0",
  primary: "#0B7A4B",
  primaryInk: "#FFFFFF",
  primarySoft: "#DDF3E6",
  navy: "#13235B",
  navySoft: "#C9D1EE",
  red: "#D62839",
  sky: "#1F6FD1",
  skySoft: "#E3EEFC",
  plus: "#0B7A4B",
  minus: "#D62839",
  minusSoft: "#FDE6E8",
  warn: "#8A5A00",
  warnSoft: "#FFF1CC",
  gold: "#F5B700",
  silver: "#A7B1C2",
  bronze: "#CD7F43",
  cat: {
    batting: "#F07A1A",
    bowling: "#1F6FD1",
    fielding: "#0FA35B",
    other: "#7A4FD6",
  } as Record<string, string>,
};

/** Hero surfaces: scoreboard navy into pitch green. */
export const HERO = ["#13235B", "#0B5E4A", "#0B7A4B"] as const;

/** Bright fills for avatars and tiles, all readable with white text. */
export const SWATCH = ["#0B7A4B", "#1F6FD1", "#D62839", "#7A4FD6", "#B0461A", "#13235B", "#0E7C86", "#B5307A"];

export const F = {
  display: "BarlowCondensed_800ExtraBold",
  displayBold: "BarlowCondensed_700Bold",
  displayItalic: "BarlowCondensed_800ExtraBold_Italic",
};

export const R = { sm: 10, md: 16, lg: 22 };
export const GAP = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };

export const SHADOW = {
  shadowColor: "#13235B",
  shadowOpacity: 0.08,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 6 },
  elevation: 3,
};

/** Header look shared by every Stack. */
export const stackOptions = {
  headerStyle: { backgroundColor: C.bg },
  headerShadowVisible: false,
  headerTintColor: C.primary,
  headerTitleStyle: { color: C.ink, fontFamily: F.display, fontSize: 22 },
  contentStyle: { backgroundColor: C.bg },
  headerBackButtonDisplayMode: "minimal" as const,
};

/** Stable colour per name, for avatars. */
export function swatchFor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return SWATCH[Math.abs(h) % SWATCH.length];
}
