# CreasePoints style lock

Mood: sporty and playful, for an amateur cricket team (players first, admins second).
No references given; palette derived from cricket itself: pitch green, red ball, scoreboard navy, trophy gold, cream "whites".
Source of truth in code: `app/src/components/theme.ts`. Change tokens there, never inline hex in screens.

## Palette (contrast checked with tastemaker check_contrast.py)
| Role | Hex | Notes |
|---|---|---|
| Background | #FFF7EA | cream, like cricket whites |
| Card | #FFFFFF | |
| Ink | #10204A | 14.87:1 on background |
| Muted | #5B6584 | 5.43:1 on background |
| Primary (pitch green) | #0B7A4B | white label 5.39:1 |
| Navy (scoreboard) | #13235B | tab bar, hero cards; white 14.8:1, gold 8.21:1 |
| Ball red (accent, penalties) | #D62839 | white 4.97:1 |
| Trophy gold | #F5B700 | only on navy or as fills, never as text on white |
| Sky (bowling) | #1F6FD1 | white 4.94:1 |
| Batting orange | #F07A1A | fills only |
| Fielding green | #0FA35B | fills only |
| Other purple | #7A4FD6 | white 5.36:1 |

Dark text on primary fails (2.94:1): button labels on green are always white.

## Type
- Display: Barlow Condensed 700/800 (+ italic) for headings, points, ranks, tab labels. Scoreboard feel.
- Body: platform system font (keeps weights working on Android without per-weight families).

## Shape and depth
- Radius: 10 / 16 / 22 (sm / md / lg), pills 999.
- Cards: white, soft shadow, no hairline borders.
- Hero surfaces: navy to green gradient.

## Icons
expo-symbols: SF Symbols on iOS, Material Symbols on Android and web. One family only, no emoji as icons.

## Motion (react-native-reanimated)
- Loading: spinning, bouncing cricket ball.
- Empty states: ball knocks the stumps, bails fly.
- Lists: rows fade up with a 35 ms stagger.
- Podium bars grow with a spring; #1 trophy bobs.
- Tab bar: highlight slides with a spring, light haptic on tap.
- Reduced motion respected through reanimated's useReducedMotion.

## Assets
Illustration vs photography: none used. Visuals are code-native cricket shapes (ball, stumps, bat) in the palette, by choice for a data app.
