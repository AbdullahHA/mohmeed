// Every number here comes straight from data the user actually generated —
// no invented stats. XP and levels follow SPEC.md §18 exactly: a trip is
// worth +100, a new country +150, a post +80, a rating +20 — summed
// from real counts, never a fabricated total. public.traveler_points (0085)
// does the sum for every profile; computeXp is only what shows until it
// answers, from what's on the phone (which doesn't have the ratings).

export type TravelerLevel = {
  tier: number;
  label: string;
};

export type TravelerXpInputs = {
  tripsCount: number;
  countriesCount: number;
  postsCount: number;
};

export function computeXp({ tripsCount, countriesCount, postsCount }: TravelerXpInputs): number {
  return tripsCount * 100 + countriesCount * 150 + postsCount * 80;
}

const LEVEL_THRESHOLDS: { min: number; label: string }[] = [
  { min: 0, label: 'سائح' },
  { min: 500, label: 'مستكشف' },
  { min: 1500, label: 'مستكشف ذهبي' },
  { min: 2500, label: 'رحّالة' },
  { min: 3000, label: 'سفير' },
];

export function computeTravelerLevel(xp: number): TravelerLevel {
  let tier = 0;
  let label = LEVEL_THRESHOLDS[0].label;
  LEVEL_THRESHOLDS.forEach((entry, index) => {
    if (xp >= entry.min) {
      tier = index;
      label = entry.label;
    }
  });
  return { tier, label };
}

export function nextLevelThreshold(xp: number): { remaining: number; label: string } | null {
  const next = LEVEL_THRESHOLDS.find((entry) => entry.min > xp);
  if (!next) return null;
  return { remaining: next.min - xp, label: next.label };
}

/** How far into the current level, 0 to 1. A new level starts empty. */
export function levelProgress(xp: number): number {
  const next = LEVEL_THRESHOLDS.find((entry) => entry.min > xp);
  if (!next) return 1;
  const from = LEVEL_THRESHOLDS[computeTravelerLevel(xp).tier].min;
  return (xp - from) / (next.min - from);
}
