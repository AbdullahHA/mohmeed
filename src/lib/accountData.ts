import AsyncStorage from '@react-native-async-storage/async-storage';

// Everything kept on the phone for one account has the account's id in its key,
// so signing out can find all of it. A new key must follow the same shape, and
// be written with `saveForAccount`.
const OWNER = /^yalla-nsafer:(?!reminder-ids:)(?:[^:]+:)+?([0-9a-f]{8}-[0-9a-f-]{27})(?::|$)/i;
/** سند's chat, the app rating, saved places and the person's own trip templates. */
export const STATE_KEY = 'yalla-nsafer:state:v1';
/** The messages someone reported, so they stay out of sight. */
export const HIDDEN_MESSAGES_KEY = 'yalla-nsafer:hidden-messages';
/** Before 1.0.3 this one was shared by everyone who used the phone. */
const OLD_SEARCHES_KEY = 'yalla-nsafer:checkin-recent-searches';

let current: string | null = null;
let signIns = 0;

/** Who is signed in, or null. Set by AuthContext before anything else changes. */
export function setCurrentAccount(userId: string | null): void {
  if (userId !== current) signIns += 1;
  current = userId;
}
export const currentAccount = () => current;
/** Changes with every sign-in and sign-out, so what is kept in memory can be dropped. */
export const signInCount = () => signIns;

/** An answer that arrives after signing out is dropped instead of saved. */
export async function saveForAccount(userId: string | null, key: string, value: string): Promise<void> {
  if (userId !== current) return;
  await AsyncStorage.setItem(key, value);
}

let last: Promise<void> = Promise.resolve();

/** Removes what the phone keeps of every account except the signed-in one.
 * What is saved nowhere else stays for its owner's next sign-in, unless the
 * account itself was deleted. */
export function forgetOtherAccounts(deletedUserId?: string): Promise<void> {
  last = last.then(() => forget(deletedUserId)).catch(() => {});
  return last;
}

async function forget(deletedUserId?: string): Promise<void> {
  const remove = [OLD_SEARCHES_KEY];
  for (const key of await AsyncStorage.getAllKeys()) {
    const owner = OWNER.exec(key)?.[1];
    if (!owner || owner === current) continue;
    if (key === `${HIDDEN_MESSAGES_KEY}:${owner}` && owner !== deletedUserId) continue;
    const kept = key === `${STATE_KEY}:${owner}` && owner !== deletedUserId ? await onlyOnPhone(key) : null;
    if (kept) await AsyncStorage.setItem(key, JSON.stringify(kept));
    else remove.push(key);
  }
  await AsyncStorage.multiRemove(remove);
}

/** Their own trip templates, and the hearts that didn't reach the server.
 * Before 1.0.4 no saved place did. */
async function onlyOnPhone(key: string): Promise<object | null> {
  try {
    const state = JSON.parse((await AsyncStorage.getItem(key)) ?? '{}');
    const tripTemplates = Array.isArray(state.tripTemplates) ? state.tripTemplates.filter((t: any) => t?.isMine) : [];
    const saved: string[] = Array.isArray(state.recommendedPlaceIds) ? state.recommendedPlaceIds : [];
    const placesToSend: Record<string, boolean> = state.placesToSend ?? Object.fromEntries(saved.map((id) => [id, true]));
    if (tripTemplates.length === 0 && Object.keys(placesToSend).length === 0) return null;
    return { tripTemplates, recommendedPlaceIds: saved.filter((id) => placesToSend[id]), placesToSend };
  } catch {
    return null;
  }
}
