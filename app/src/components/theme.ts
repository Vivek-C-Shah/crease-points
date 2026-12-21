export const C = {
  bg: "#F4F5F1",
  card: "#FFFFFF",
  ink: "#15201A",
  muted: "#5E6B63",
  faint: "#8A968F",
  line: "#E2E6DF",
  primary: "#1D6B42",
  primaryInk: "#FFFFFF",
  primarySoft: "#E3F0E8",
  plus: "#167A3E",
  minus: "#B3261E",
  minusSoft: "#FBE9E7",
  warn: "#8A5A00",
  warnSoft: "#FFF4DB",
  gold: "#B98A12",
  silver: "#7D8790",
  bronze: "#9A5B2E",
  cat: {
    batting: "#1D6B42",
    bowling: "#2D5DA8",
    fielding: "#B5701B",
    other: "#6F6A86",
  } as Record<string, string>,
};

export const R = { sm: 8, md: 12, lg: 16 };
export const GAP = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };

/** Header look shared by every Stack. */
export const stackOptions = {
  headerStyle: { backgroundColor: C.bg },
  headerShadowVisible: false,
  headerTintColor: C.primary,
  headerTitleStyle: { color: C.ink, fontWeight: "700" as const },
  contentStyle: { backgroundColor: C.bg },
  headerBackButtonDisplayMode: "minimal" as const,
};
