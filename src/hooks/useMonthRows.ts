import { useMemo } from 'react';
import type { ImageSourcePropType } from 'react-native';
import useSeasonalHighlights from './useSeasonalHighlights';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import type { Destination } from '../data/destinations';
import { ageApproxFromBirthDate, rankForTraveler } from '../lib/recommendations';

export type MonthRow = { key: string; city: Destination; title: string; subtitle: string; photo: ImageSourcePropType };

/** All that suits a month (1-12): what the team picked, then its other cities, the best ones for this person first. */
export default function useMonthRows(month: number): MonthRow[] {
  const { profile } = useAuth();
  const { destinations } = useContent();
  const highlights = useSeasonalHighlights(month);

  return useMemo(() => {
    const picked = highlights.flatMap((highlight) => {
      const city = destinations.find((d) => d.id === highlight.destinationId);
      return city
        ? [{ key: highlight.id, city, title: highlight.label, subtitle: city.name, photo: highlight.imageUrl ? { uri: highlight.imageUrl } : city.image }]
        : [];
    });
    const others = destinations.filter((d) => d.bestMonths.includes(month) && !picked.some((row) => row.city.id === d.id));
    const best = profile
      ? rankForTraveler(others, {
          interests: profile.interests,
          maritalStatus: profile.maritalStatus,
          ageApprox: ageApproxFromBirthDate(profile.birthDate),
        })
      : others;
    return [...picked, ...best.map((city) => ({ key: city.id, city, title: city.name, subtitle: city.tagline, photo: city.image }))];
  }, [highlights, destinations, profile, month]);
}
