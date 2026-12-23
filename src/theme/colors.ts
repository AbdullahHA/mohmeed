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

// Named fontSize steps for screens that set raw `fontSize` inline (most of
// them, historically) instead of spreading a full `type.*` variant from
// theme/typography.ts. Before this existed, screens invented their own
// numbers freely — a grep across src/ turned up 23 distinct values,
// several a hair apart (9.5, 10.5, 11.5, 12.5, 13.5) for no reason tied to
// hierarchy. These 9 steps consolidate that spread; where a step's value
// matches one of theme/typography.ts's `type` variants (12=badge/caption,
// 14=body/bodyStrong, 22=title, 28=display) it's the same
// pixel size on purpose, so the two systems never drift apart.
// Nothing is smaller than 12 (brand guide): `tiny` and `small` used to be 10
// and 11, and keep their names so each use still says how minor the text is.
export const fontSize = {
  tiny: 12,
  small: 12,
  base: 12,
  body: 13,
  bodyLg: 14,
  subtitle: 16,
  title: 18,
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

// Matches yalla-handoff/theme/native/tokens.ts's `radius` scale exactly:
// sm = small chips, md = buttons, lg = small cards, card = standard
// cards, xl = large rounded corners, sheet = bottom-sheet modals.
export const radius = {
  sm: 8,
  md: 12,
  lg: 14,
  card: 18,
  xl: 22,
  sheet: 28,
  pill: 999,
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
