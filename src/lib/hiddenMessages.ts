import { useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { currentAccount, HIDDEN_MESSAGES_KEY, saveForAccount } from './accountData';

// Messages this person reported. They stop showing on this phone only: the
// server doesn't know about it, and for others nothing changes.

const MAX_KEPT = 500;

type State = { owner: string; ids: ReadonlySet<string> };

let state: State | null = null;
let reading: { owner: string; done: Promise<void> } | null = null;
const listeners = new Set<() => void>();

const keyOf = (owner: string) => `${HIDDEN_MESSAGES_KEY}:${owner}`;

function show(next: State) {
  state = next;
  listeners.forEach((l) => l());
}

function read(owner: string): Promise<void> {
  if (state?.owner === owner) return Promise.resolve();
  if (reading?.owner !== owner) {
    const done = AsyncStorage.getItem(keyOf(owner))
      .then((raw) => new Set<string>(raw ? JSON.parse(raw) : []))
      .catch(() => new Set<string>())
      .then((ids) => {
        if (currentAccount() === owner) show({ owner, ids });
        reading = null;
      });
    reading = { owner, done };
  }
  return reading!.done;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const NONE: ReadonlySet<string> = new Set();
const mine = () => (!currentAccount() ? NONE : state?.owner === currentAccount() ? state.ids : null);

/** Null until the phone's list is read. */
export function useHiddenMessages(): ReadonlySet<string> | null {
  const owner = currentAccount();
  useEffect(() => {
    if (owner) void read(owner);
  }, [owner]);
  return useSyncExternalStore(subscribe, mine, mine);
}

export async function hideMessage(id: string): Promise<void> {
  const owner = currentAccount();
  if (!owner) return;
  await read(owner);
  const ids = [...(mine() ?? []), id].slice(-MAX_KEPT);
  show({ owner, ids: new Set(ids) });
  await saveForAccount(owner, keyOf(owner), JSON.stringify(ids)).catch(() => {});
}
