import type { Destination } from '../data/destinations';

// Must match PersonalInfoScreen.tsx's MARITAL_OPTIONS values exactly —
// these are stored verbatim in profiles.marital_status.
const MARRIED = 'متزوج';
const SINGLE = 'أعزب';
const YOUNG_AGE_CUTOFF = 30;

export type TravelerSignal = {
  /** profile.interests — the user's own explicit picks (onboarding quiz /
   * Interests screen). The primary, most trustworthy signal. */
  interests: string[];
  maritalStatus: string | null;
  ageApprox: number | null;
};

/** Mirrors AppState.tsx's sendGuideMessage age calculation (same "hasn't
 * had this year's birthday yet → subtract one" rule), so the two places
 * agree on what "ageApprox" means from the same `profile.birthDate`. */
export function ageApproxFromBirthDate(birthDate: string | null, now: Date = new Date()): number | null {
  if (!birthDate) return null;
  const birth = new Date(birthDate);
  if (Number.isNaN(birth.getTime())) return null;
  let age = now.getFullYear() - birth.getFullYear();
  const hadBirthdayThisYear =
    now.getMonth() > birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() >= birth.getDate());
  if (!hadBirthdayThisYear) age -= 1;
  return age;
}

/** Simple RULE-BASED (not ML) score for how relevant a destination is to
 * this traveler tonight. Explicit interest-tag overlap is the primary
 * signal; marital status + rough age only add a small nudge toward a
 * plausible "traveler type" (honeymoon-stage / family / young solo) and
 * never override real interest overlap. */
export function scoreDestinationForTraveler(
  destination: Destination,
  signal: TravelerSignal,
  now: Date = new Date()
): number {
  let score = destination.interests.filter((tag) => signal.interests.includes(tag)).length * 4;

  const isMarried = signal.maritalStatus === MARRIED;
  const isSingle = signal.maritalStatus === SINGLE;
  const isYoung = signal.ageApprox !== null && signal.ageApprox <= YOUNG_AGE_CUTOFF;

  if (isMarried && isYoung) {
    // honeymoon-stage nudge
    if (destination.interests.includes('رومانسي')) score += 2;
    if (destination.interests.includes('شواطئ')) score += 1;
  } else if (isMarried) {
    // family-stage nudge
    if (destination.interests.includes('عائلي')) score += 2;
    if (destination.interests.includes('ثقافة')) score += 1;
  } else if (isSingle && isYoung) {
    // young solo traveler nudge
    if (destination.interests.includes('مغامرة')) score += 2;
    if (destination.interests.includes('ثقافة')) score += 1;
  }

  // Tiny seasonal nudge so this doesn't fight HomeScreen's existing
  // "best this month" section — never enough to outrank real interest overlap.
  if (destination.bestMonths.includes(now.getMonth() + 1)) score += 1;

  return score;
}

/** Top-scoring destinations for this traveler, highest first. Only
 * destinations with a positive score are returned, so a profile with no
 * interests/marital status/birth date yields an empty list instead of a
 * fake "recommended" ranking of everything. */
export function getRecommendedDestinations(
  destinations: Destination[],
  signal: TravelerSignal,
  limit = 6,
  now: Date = new Date()
): Destination[] {
  return destinations
    .map((destination) => ({ destination, score: scoreDestinationForTraveler(destination, signal, now) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.destination);
}
