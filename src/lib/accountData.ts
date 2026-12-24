import AsyncStorage from '@react-native-async-storage/async-storage';

// Everything kept on the phone for one account has the account's id in its key,
// so signing out can find all of it. A new key must follow the same shape, and
// be written with `saveForAccount`.
const OWNER = /^yalla-nsafer:(?!reminder-ids:)(?:[^:]+:)+?([0-9a-f]{8}-[0-9a-f-]{27})(?::|$)/i;
/** سند's chat, the app rating and the person's own trip templates. */
export const STATE_KEY = 'yalla-nsafer:state:v1';
/** Before 1.0.3 this one was shared by everyone who used the phone. */
const OLD_SEARCHES_KEY = 'yalla-nsafer:checkin-recent-searches';

let current: string | null = null;

/** Who is signed in, or null. Set by AuthContext before anything else changes. */
export function setCurrentAccount(userId: string | null): void {
  current = userId;
}
export const currentAccount = () => current;

/** An answer that arrives after signing out is dropped instead of saved. */
export async function saveForAccount(userId: string | null, key: string, value: string): Promise<void> {
  if (userId !== current) return;
  await AsyncStorage.setItem(key, value);
}

let last: Promise<void> = Promise.resolve();

/** Removes what the phone keeps of every account except the signed-in one.
 * Trip templates stay for their owner's next sign-in, because they are saved
 * nowhere else, unless the account itself was deleted. */
export function forgetOtherAccounts(deletedUserId?: string): Promise<void> {
  last = last.then(() => forget(deletedUserId)).catch(() => {});
  return last;
}

async function forget(deletedUserId?: string): Promise<void> {
  const remove = [OLD_SEARCHES_KEY];
  for (const key of await AsyncStorage.getAllKeys()) {
    const owner = OWNER.exec(key)?.[1];
    if (!owner || owner === current) continue;
    const templates = key === `${STATE_KEY}:${owner}` && owner !== deletedUserId ? await ownTemplates(key) : [];
    if (templates.length > 0) await AsyncStorage.setItem(key, JSON.stringify({ tripTemplates: templates }));
    else remove.push(key);
  }
  await AsyncStorage.multiRemove(remove);
}

async function ownTemplates(key: string): Promise<unknown[]> {
  try {
    const { tripTemplates } = JSON.parse((await AsyncStorage.getItem(key)) ?? '{}');
    return Array.isArray(tripTemplates) ? tripTemplates.filter((t) => t?.isMine) : [];
  } catch {
    return [];
  }
}
