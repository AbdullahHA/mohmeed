import React, { useMemo } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { View } from 'react-native';
import HomeRow from './HomeRow';
import SectionHeader from '../SectionHeader';
import { spacing } from '../../theme/colors';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import useSeasonalHighlights from '../../hooks/useSeasonalHighlights';
import { ageApproxFromBirthDate, rankForTraveler } from '../../lib/recommendations';
import { formatTripMonth, toIsoDate } from '../../lib/tripDates';
import type { RootStackParamList } from '../../navigation/types';

const CITIES_SHOWN = 2;

/** Two cities that suit the month: what the team picked, then the best ones for this person. */
export default function HomeMonth({ now }: { now: Date }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { profile } = useAuth();
  const { destinations } = useContent();
  const month = now.getMonth() + 1;
  const highlights = useSeasonalHighlights(month);

  const rows = useMemo(() => {
    const picked = highlights.flatMap((highlight) => {
      const city = destinations.find((d) => d.id === highlight.destinationId);
      return city
        ? [{ city, title: highlight.label, subtitle: city.name, photo: highlight.imageUrl ? { uri: highlight.imageUrl } : city.image }]
        : [];
    });
    const thisMonth = destinations.filter((d) => d.bestMonths.includes(month));
    const best = profile
      ? rankForTraveler(thisMonth, {
          interests: profile.interests,
          maritalStatus: profile.maritalStatus,
          ageApprox: ageApproxFromBirthDate(profile.birthDate),
        })
      : thisMonth;
    const all = [...picked, ...best.map((city) => ({ city, title: city.name, subtitle: city.tagline, photo: city.image }))];
    return all.filter((row, i) => all.findIndex((other) => other.city.id === row.city.id) === i).slice(0, CITIES_SHOWN);
  }, [highlights, destinations, profile, month]);

  if (rows.length === 0) return null;
  return (
    <>
      <SectionHeader
        title={`وش يناسب ${formatTripMonth(toIsoDate(now))}؟`}
        actionLabel="المزيد"
        onActionPress={() => navigation.navigate('MainTabs', { screen: 'Discover' })}
      />
      {rows.map(({ city, title, subtitle, photo }) => (
        <HomeRow
          key={city.id}
          photo={photo}
          destinationId={city.id}
          title={title}
          subtitle={subtitle}
          onPress={() => navigation.navigate('DestinationDetail', { destinationId: city.id })}
        />
      ))}
      <View style={{ height: spacing.md }} />
    </>
  );
}
