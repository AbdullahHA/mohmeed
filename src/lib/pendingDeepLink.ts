import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

// A trip-invite link (yallansafer://join/<code>) tapped while the person is
// logged out is lost today: App.tsx's Gate() renders AuthGateScreen with no
// NavigationContainer mounted, so React Navigation's own linking listeners
// never see it. Stash the code here when that happens, and replay it once a
// NavigationContainer does mount (see App.tsx's linking.getInitialURL).
const KEY = 'pending_join_code';
const JOIN_URL_RE = /(?:yallansafer:\/\/join\/|\/go\/#j=)([A-Za-z0-9]+)/;

export function extractJoinCode(url: string): string | null {
  const match = url.match(JOIN_URL_RE);
  return match ? match[1] : null;
}

export async function storePendingJoinCode(code: string) {
  await AsyncStorage.setItem(KEY, code);
}

export async function consumePendingJoinCode(): Promise<string | null> {
  const code = await AsyncStorage.getItem(KEY);
  if (code) await AsyncStorage.removeItem(KEY);
  return code;
}

// A guest who pressed «انضم للرحلة» and went to sign up. Kept apart from the
// code: a link alone must never add anyone to a trip.
const JOINING_KEY = 'pending_join_pressed';

export type JoiningTrip = { code: string; title: string };

export async function storeJoiningTrip(trip: JoiningTrip) {
  await AsyncStorage.setItem(JOINING_KEY, JSON.stringify(trip));
}

export async function readJoiningTrip(): Promise<JoiningTrip | null> {
  try {
    const saved = await AsyncStorage.getItem(JOINING_KEY);
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}

export async function forgetJoiningTrip() {
  await AsyncStorage.removeItem(JOINING_KEY);
}

// Same deferred-link problem, for a shared profile link
// (yallansafer://user/<username>). The route itself (UserProfile) takes a
// userId, not a username, so the raw username is resolved to an id first
// (see resolveUsernameToUserId) wherever this link is handled — the id is
// what actually reaches UserProfileScreen, which never needs to know a
// username-based link existed.
const USER_KEY = 'pending_profile_username';
const USER_URL_RE = /yallansafer:\/\/user\/([a-z0-9_]+)/;
const USER_ID_KEY = 'pending_profile_id';

export function extractProfileUsername(url: string): string | null {
  const match = url.match(USER_URL_RE);
  return match ? match[1] : null;
}

export async function storePendingProfileUsername(username: string) {
  await AsyncStorage.setItem(USER_KEY, username);
}

export async function consumePendingProfileUsername(): Promise<string | null> {
  const username = await AsyncStorage.getItem(USER_KEY);
  if (username) await AsyncStorage.removeItem(USER_KEY);
  return username;
}

// A guest can't read profiles, so the one they opened waits here until they
// sign in.
export async function storePendingProfileId(userId: string) {
  await AsyncStorage.setItem(USER_ID_KEY, userId);
}

export async function consumePendingProfileId(): Promise<string | null> {
  const userId = await AsyncStorage.getItem(USER_ID_KEY);
  if (userId) await AsyncStorage.removeItem(USER_ID_KEY);
  return userId;
}

/** Null when nobody has it; throws when it couldn't be looked up. */
export async function resolveUsernameToUserId(username: string): Promise<string | null> {
  // A plain `select` here would silently return nothing while logged out:
  // migrations 0056/0057 revoke table-wide select on `profiles` from both
  // `authenticated` and `anon`, re-granting the column list only to
  // `authenticated` — and this exact lookup runs as `anon` on a logged-out
  // tap, the deep link's whole reason to exist. `resolve_username_to_id()`
  // (migration 0059) is a narrow security-definer RPC granted to both
  // roles, same shape as the existing `username_available()`.
  const { data, error } = await supabase.rpc('resolve_username_to_id', { check_username: username });
  if (error) throw error;
  return data ?? null;
}

// A shared community link (yallansafer://community/<id>). Kept both when the
// sign-in page is showing and when a guest has to sign up to join.
const COMMUNITY_KEY = 'pending_community_id';
const COMMUNITY_URL_RE = /yallansafer:\/\/community\/([^/?#\s]+)/;

export function extractCommunityId(url: string): string | null {
  const match = url.match(COMMUNITY_URL_RE);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

export async function storePendingCommunityId(communityId: string) {
  await AsyncStorage.setItem(COMMUNITY_KEY, communityId);
}

export async function consumePendingCommunityId(): Promise<string | null> {
  const communityId = await AsyncStorage.getItem(COMMUNITY_KEY);
  if (communityId) await AsyncStorage.removeItem(COMMUNITY_KEY);
  return communityId;
}

// A shared place (yallansafer://place/<id>), opened before signing in or
// choosing to browse.
const PLACE_KEY = 'pending_place_id';
const PLACE_URL_RE = /yallansafer:\/\/place\/([A-Za-z0-9_-]+)/;

export function extractPlaceId(url: string): string | null {
  return url.match(PLACE_URL_RE)?.[1] ?? null;
}

export async function storePendingPlaceId(placeId: string) {
  await AsyncStorage.setItem(PLACE_KEY, placeId);
}

export async function consumePendingPlaceId(): Promise<string | null> {
  const placeId = await AsyncStorage.getItem(PLACE_KEY);
  if (placeId) await AsyncStorage.removeItem(PLACE_KEY);
  return placeId;
}

// "عندي دعوة لرحلة" on the first screen: the page for typing the code opens
// as soon as the app itself does.
const INVITE_KEY = 'pending_invite_page';

export async function storePendingInvitePage() {
  await AsyncStorage.setItem(INVITE_KEY, '1');
}

export async function consumePendingInvitePage(): Promise<boolean> {
  const wanted = await AsyncStorage.getItem(INVITE_KEY);
  if (wanted) await AsyncStorage.removeItem(INVITE_KEY);
  return !!wanted;
}
