import type { RootStackParamList } from './types';

/** Screens that slide up over the app: making or editing one thing, then closing. */
const FULL_SCREEN: ReadonlySet<string> = new Set<keyof RootStackParamList>([
  'CreateTrip',
  'TripDatesVote',
  'TripSummary',
  'TripCard',
  'DayMap',
  'Documents',
  'DocumentView',
  'JoinTrip',
  'AddFriend',
  'NewSupportTicket',
  'LocationShare',
  'LocationView',
  'EditProfile',
  'YearWrapped',
  'AddLoyaltyMembership',
  'AddWishlistItem',
  'AddVisitedPlace',
  'CheckInSearch',
  'AddTravelPost',
  'OnboardingQuiz',
  'CreateTripTemplate',
]);

type RouteLike = { key: string; name: string };

/**
 * Whether a screen has to cover the whole screen.
 *
 * On iOS the stack turns any screen opened after a modal into a sheet that sits
 * lower than the top of the screen. KeyboardAvoidingView doesn't know about that
 * gap, so the keyboard hid the save button. Such a screen is opened full screen.
 */
export function opensFullScreen(route: RouteLike, routes: readonly RouteLike[]): boolean {
  if (FULL_SCREEN.has(route.name)) return true;
  const index = routes.findIndex((item) => item.key === route.key);
  const before = index === -1 ? routes : routes.slice(0, index);
  return before.some((item) => FULL_SCREEN.has(item.name));
}
