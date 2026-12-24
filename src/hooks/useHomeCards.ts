import { useCallback, useEffect, useState } from 'react';
import {
  currentHomeCards,
  dayOf,
  isStillClosed,
  loadHomeCards,
  loadSavedHomeCards,
  saveClosedCards,
  type ClosedCards,
  type HomeCardKey,
} from '../lib/homeCards';

// Closed since the app opened. A card set to come back "next time" stays away until then.
const closedThisVisit = new Set<string>();

/** Home's cards: the dashboard's choices, and which ones this person closed. */
export default function useHomeCards(currentHour: number) {
  const [settings, setSettings] = useState(currentHomeCards);
  // Null until read, so a closed card never flashes.
  const [closed, setClosed] = useState<ClosedCards | null>(null);

  useEffect(() => {
    let active = true;
    loadSavedHomeCards().then((saved) => {
      if (!active) return;
      setSettings(saved.settings);
      setClosed(saved.closed);
    });
    return () => {
      active = false;
    };
  }, []);

  // Again every hour and on coming back to the app, so turning a card off in
  // the dashboard reaches people who never quit it.
  const ready = closed !== null;
  useEffect(() => {
    if (!ready) return;
    let active = true;
    loadHomeCards()
      .then((next) => {
        if (active) setSettings(next);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [ready, currentHour]);

  /** `instance` tells this year's card from next year's. */
  const isVisible = useCallback(
    (key: HomeCardKey, instance: string) => {
      const id = `${key}:${instance}`;
      const { enabled, hideDays } = settings[key];
      if (!closed || !enabled) return false;
      if (hideDays === 0) return !closedThisVisit.has(id);
      return !isStillClosed(closed[id], hideDays, dayOf(new Date(currentHour)));
    },
    [settings, closed, currentHour]
  );

  const close = useCallback((key: HomeCardKey, instance: string) => {
    const id = `${key}:${instance}`;
    closedThisVisit.add(id);
    setClosed((previous) => {
      const next = { ...previous, [id]: dayOf(new Date()) };
      saveClosedCards(next);
      return next;
    });
  }, []);

  return { settings, isVisible, close };
}
