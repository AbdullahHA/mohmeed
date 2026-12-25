import { useMemo } from 'react';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import { buildTravelStats, type TravelStats } from '../lib/travelStats';
import { computeTravelerLevel, computeXp, levelProgress, nextLevelThreshold, type TravelerLevel } from '../utils/travelerStats';
import { useTravelerPoints } from './useTravelerPoints';

export type MyTravelStats = TravelStats & {
  level: TravelerLevel;
  /** How far into the current level, 0 to 1. */
  progress: number;
  /** «باقي 100 نقطة عشان تصير…», or that this is the last one. */
  caption: string;
};

/** Your own countries, stamps and level. */
export function useMyTravelStats(): MyTravelStats {
  const { visitedStamps, manualVisitedPlaces, trips, myPosts } = useAppState();
  const { cityOf } = useContent();
  const { profile } = useAuth();
  const stats = useMemo(
    () => buildTravelStats(visitedStamps, manualVisitedPlaces, cityOf),
    [visitedStamps, manualVisitedPlaces, cityOf]
  );
  const points = useTravelerPoints(profile?.id, `${trips.length}|${stats.countriesCount}|${myPosts.length}`);
  const xp = points ?? computeXp({ tripsCount: trips.length, countriesCount: stats.countriesCount, postsCount: myPosts.length });
  const next = nextLevelThreshold(xp);
  return {
    ...stats,
    level: computeTravelerLevel(xp),
    progress: levelProgress(xp),
    caption: next
      ? `باقي ${next.remaining.toLocaleString('en-US')} نقطة عشان تصير «${next.label}»`
      : 'وصلت لأعلى مستوى',
  };
}
