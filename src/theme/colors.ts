// Brand palette, aligned with the yalla-handoff design tokens
// (yalla-handoff/theme/native/tokens.ts). `accent` plays the same role as
// the handoff's "gold" (stars, level, attention), and `primaryDark` plays
// the role of the handoff's "navy" (the dark passport card). All text
// colors meet WCAG contrast ≥ 4.5:1 in both modes.
export const colors = {
  background: '#f6f8fb',
  surface: '#ffffff',
  surfaceAlt: '#eef1f7',
  border: '#e3e7f0',
  primary: '#0151e3',
  // Blue text and icons. `primary` itself is for fills: in dark mode it's too
  // dark to read as text. Same as the dashboard's `--primary-ink`.
  primaryInk: '#0151e3',
  primaryDark: '#16245c',
  primarySoft: '#ddecff',
  // Text and icons on `primarySoft`. Not `primaryDark`: that one stays navy in
  // dark mode, where it can't be read.
  textOnSoft: '#16245c',
  accent: '#d9932b',
  accentDark: '#8f5a0c',
  accentSoft: '#fbefd9',
  red: '#d0433a',
  redDark: '#b3322a',
  redSoft: '#fdeceb',
  text: '#141a2b',
  textMuted: '#5b6378',
  textFaint: '#646d84',
  textOnPrimary: '#ffffff',
  overlay: 'rgba(8,10,20,0.5)',
  success: '#1f9d63',
  successDark: '#13744a',
  successSoft: '#daf7e4',
  warning: '#F2B900',
  warningDark: '#7a5c00',
  warningSoft: '#fdf0c0',
  heart: '#e4405e',
  scrimEnd: 'rgba(0,0,0,0.6)',
  tabBar: 'rgba(255,255,255,0.92)',
};

// Dark counterpart — same keys, so any screen can swap in this palette
// via ThemeContext without changing how it reads `colors.xxx`.
export const darkColors: typeof colors = {
  background: '#10162a',
  surface: '#18203a',
  surfaceAlt: '#1d2644',
  border: '#263052',
  primary: '#2c6be7',
  primaryInk: '#83b0ff',
  primaryDark: '#22337a',
  primarySoft: '#162c55',
  textOnSoft: '#83b0ff',
  accent: '#eab05a',
  accentDark: '#eab05a',
  accentSoft: '#3a2c14',
  red: '#f3625d',
  redDark: '#ff8a85',
  redSoft: '#40201f',
  text: '#eef1fa',
  textMuted: '#98a1ba',
  textFaint: '#8590ae',
  textOnPrimary: '#ffffff',
  overlay: 'rgba(0,0,0,0.6)',
  success: '#3fbf85',
  successDark: '#3fbf85',
  successSoft: '#163524',
  warning: '#F2B900',
  warningDark: '#F2B900',
  warningSoft: '#3a3210',
  heart: '#fd6178',
  scrimEnd: 'rgba(0,0,0,0.65)',
  tabBar: 'rgba(24,32,58,0.92)',
};

export type ThemeColors = typeof colors;

/** Fixed colors: same value in both light and dark mode. */
export const fixedColors = {
  stamps: ['#e07b24', '#1f9d63', '#2a55d8', '#b2449a', '#2a9bb0'],
  category: {
    food: '#e07b24',
    cafe: '#8b5d37',
    events: '#b2449a',
    experiences: '#2a9bb0',
    hotels: '#2a55d8',
    landmarks: '#ab5637',
    nature: '#1f9d63',
    shopping: '#6b55df',
  },
} as const;

// Matches yalla-handoff/theme/native/tokens.ts's `space` scale exactly.
// `xxs` is an alias for the existing `xs` value so nothing that already
// reads `spacing.xs` needs to change; `gutter`/`section` are newly added
// (the handoff distinguishes screen-edge gutters and section gaps from
// generic spacing, which this scale didn't have a slot for before).
export const spacing = {
  xxs: 4,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  gutter: 16,
  section: 20,
  xl: 24,
  xxl: 32,
};

// The brand guide's text sizes: 12, 14, 15, 17, 22, 28, the same as `type` in
// theme/typography.ts and the dashboard's `--text-*`. Several names share a
// size so each use still says how minor the text is.
export const fontSize = {
  tiny: 12,
  small: 12,
  base: 12,
  body: 14,
  bodyLg: 14,
  subtitle: 15,
  title: 17,
  heading: 22,
  hero: 28,
};

// The five icon sizes (brand guide): xs beside small text, sm in buttons and
// chips, md on its own or in a small circle, lg in headers and list rows, xl in
// empty states.
export const iconSize = {
  xs: 14,
  sm: 16,
  md: 20,
  lg: 24,
  xl: 32,
};

// The five corners in the brand guide: 8 chips and badges, 12 fields and small
// cards, 18 cards, 28 bottom sheets, and pill. `lg` and `xl` used to be 14 and
// 22, and keep their names so call sites don't have to change.
export const radius = {
  sm: 8,
  md: 12,
  lg: 12,
  card: 18,
  xl: 18,
  sheet: 28,
  // Buttons, text fields and filter chips.
  button: 12,
  // Badges and small chips, under about 30pt tall.
  tag: 8,
  // Only real circles (avatars, icon-only buttons, radio dots), progress bars,
  // switches and the tab bar. Never a button or chip with text.
  pill: 999,
};

// On a wide screen (iPad, an open foldable) nothing runs from side to side: a
// page stays in a column in the middle, and a bottom sheet or the tab bar is
// narrower. No phone is this wide.
export const maxWidth = {
  page: 700,
  sheet: 520,
};

// A single soft shadow every card can share, instead of each screen
// inventing its own shadow values — keeps elevation calm and consistent.
export const cardShadow = {
  shadowColor: '#0A1426',
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.06,
  shadowRadius: 12,
  elevation: 2,
};
