import 'react-native-url-polyfill/auto';
import 'react-native-get-random-values';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as aesjs from 'aes-js';
import { createClient, type Session } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY — set them in .env'
  );
}

// Nested/cross-site iframes (e.g. an embedded preview) can have persistent
// storage (localStorage/IndexedDB) blocked by the browser (Safari ITP and
// similar). AsyncStorage would then throw on every call, which otherwise
// breaks the whole auth client (sign up/in never resolve). Fall back to an
// in-memory store per call so auth still works for that session, just
// without surviving a reload.
const memoryStore = new Map<string, string>();
let persistentStorageBroken = false;

// Some device/OS combinations (no secure hardware, a corrupted Keystore,
// rare Keychain errors after a device restore) can make SecureStore itself
// throw. Once that's observed, stop trying to encrypt for the rest of this
// app run and fall back to storing the session unencrypted — degraded to
// this update's pre-existing risk level, not a broken login.
let secureStorageBroken = false;

// Supabase's session blob (access + refresh token + metadata) routinely
// exceeds SecureStore's ~2KB per-value limit on native, so it can't be
// handed to SecureStore directly. Instead: encrypt the session with a
// random AES key, keep the (small, well under 2KB) key in SecureStore
// (iOS Keychain / Android Keystore), and keep only the ciphertext in
// AsyncStorage — recommended Supabase + Expo pattern. Web has no
// SecureStore/Keychain equivalent, so it keeps using plain AsyncStorage
// there (same as before; native is where unencrypted-at-rest mattered).
async function encryptForStorage(key: string, value: string): Promise<string> {
  const encryptionKey = crypto.getRandomValues(new Uint8Array(256 / 8));
  const cipher = new aesjs.ModeOfOperation.ctr(encryptionKey, new aesjs.Counter(1));
  const encryptedBytes = cipher.encrypt(aesjs.utils.utf8.toBytes(value));
  await SecureStore.setItemAsync(key, aesjs.utils.hex.fromBytes(encryptionKey));
  return aesjs.utils.hex.fromBytes(encryptedBytes);
}

async function decryptFromStorage(key: string, encryptedHex: string): Promise<string | null> {
  try {
    const encryptionKeyHex = await SecureStore.getItemAsync(key);
    if (!encryptionKeyHex) return null;
    const cipher = new aesjs.ModeOfOperation.ctr(aesjs.utils.hex.toBytes(encryptionKeyHex), new aesjs.Counter(1));
    const decryptedBytes = cipher.decrypt(aesjs.utils.hex.toBytes(encryptedHex));
    return aesjs.utils.utf8.fromBytes(decryptedBytes);
  } catch {
    // Covers both "SecureStore itself threw" and "ciphertext doesn't match
    // this key" (e.g. a plain pre-encryption session) — either way, "no
    // session" is the safe outcome, not a crash.
    return null;
  }
}

const resilientStorage = {
  async getItem(key: string): Promise<string | null> {
    let stored: string | null = null;
    if (!persistentStorageBroken) {
      try {
        stored = await AsyncStorage.getItem(key);
      } catch {
        persistentStorageBroken = true;
      }
    } else {
      stored = memoryStore.get(key) ?? null;
    }
    if (!stored) return null;
    if (Platform.OS === 'web' || secureStorageBroken) return stored;
    // A session saved before this encryption layer shipped is plain JSON,
    // not hex ciphertext — decryptFromStorage would just fail to find a
    // matching SecureStore key and return null, which correctly reads as
    // "no session" (one-time re-login) rather than crashing.
    return decryptFromStorage(key, stored);
  },
  async setItem(key: string, value: string): Promise<void> {
    let toStore = value;
    if (Platform.OS !== 'web' && !secureStorageBroken) {
      try {
        toStore = await encryptForStorage(key, value);
      } catch {
        secureStorageBroken = true;
        toStore = value;
      }
    }
    memoryStore.set(key, toStore);
    if (!persistentStorageBroken) {
      try {
        await AsyncStorage.setItem(key, toStore);
      } catch {
        persistentStorageBroken = true;
      }
    }
  },
  async removeItem(key: string): Promise<void> {
    memoryStore.delete(key);
    if (Platform.OS !== 'web') {
      await SecureStore.deleteItemAsync(key).catch(() => {});
    }
    if (!persistentStorageBroken) {
      try {
        await AsyncStorage.removeItem(key);
      } catch {
        persistentStorageBroken = true;
      }
    }
  },
};

// The library's own default name, spelled out so the code below can read it.
const SESSION_KEY = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;

/** The signed-in session kept on the phone, even when its token has expired
 * and there's no connection to renew it. `supabase.auth.getSession()` answers
 * "no session" in that case, which would look like being signed out. */
export async function readStoredSession(): Promise<Session | null> {
  try {
    const raw = await resilientStorage.getItem(SESSION_KEY);
    const session = raw ? (JSON.parse(raw) as Session) : null;
    return session?.refresh_token && session.user?.id ? session : null;
  } catch {
    return null;
  }
}

/** False only when the phone really has no session: one that can't be read for
 * now, like before the first unlock, still counts. */
export async function hasStoredSession(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(SESSION_KEY)) !== null;
  } catch {
    return true;
  }
}

/** For when the library can't sign out by itself: an expired token and no connection. */
export const removeStoredSession = () => resilientStorage.removeItem(SESSION_KEY);

// For about a minute after a failed token renewal the library sends requests
// as a guest. The database then hides the user's own rows and refuses their
// writes, as if they had lost access. Failing like a dropped connection
// instead keeps the saved copy on screen and the write waiting for a retry.
const fetchAsUser: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!url.includes('/auth/v1/')) {
    const authorization = new Headers(init?.headers).get('Authorization');
    const asGuest = !authorization || authorization === `Bearer ${supabaseAnonKey}`;
    if (asGuest && (await readStoredSession())) throw new TypeError('Network request failed');
  }
  return fetch(input, init);
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: { fetch: fetchAsUser },
  auth: {
    storageKey: SESSION_KEY,
    storage: resilientStorage,
    autoRefreshToken: true,
    persistSession: true,
    // Web needs this to pick up the access/refresh tokens Google OAuth
    // appends to the redirect URL; native handles its own callback via
    // expo-web-browser's auth session instead (see signInWithGoogle).
    detectSessionInUrl: Platform.OS === 'web',
  },
});
