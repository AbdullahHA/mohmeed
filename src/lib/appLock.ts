import { useSyncExternalStore } from 'react';

// Whether the Face ID lock is covering the app. The screens stay mounted behind
// it, so what would open or show something by itself waits here for the unlock.

let locked = false;
let waiting: (() => void)[] = [];
const listeners = new Set<() => void>();

export function setAppLocked(next: boolean) {
  if (next === locked) return;
  locked = next;
  listeners.forEach((listener) => listener());
  if (locked) return;
  const ready = waiting;
  waiting = [];
  ready.forEach((run) => run());
}

export function useAppLocked(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => locked,
    () => locked
  );
}

/** Runs now, or once the app is unlocked. */
export function whenUnlocked(run: () => void) {
  if (locked) waiting.push(run);
  else run();
}
