import React from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { View } from 'react-native';
import HomeRow from './HomeRow';
import SectionHeader from '../SectionHeader';
import { spacing } from '../../theme/colors';
import useMonthRows from '../../hooks/useMonthRows';
import { formatTripMonth, toIsoDate } from '../../lib/tripDates';
import type { RootStackParamList } from '../../navigation/types';

const CITIES_SHOWN = 2;

/** Two cities that suit the month. «المزيد» opens all of it. */
export default function HomeMonth({ now }: { now: Date }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const all = useMonthRows(now.getMonth() + 1);
  const rows = all.filter((row, i) => all.findIndex((other) => other.city.id === row.city.id) === i).slice(0, CITIES_SHOWN);

  if (rows.length === 0) return null;
  return (
    <>
      <SectionHeader
        title={`وش يناسب ${formatTripMonth(toIsoDate(now))}؟`}
        actionLabel="المزيد"
        onActionPress={() => navigation.navigate('Month')}
      />
      {rows.map(({ key, city, title, subtitle, photo }) => (
        <HomeRow
          key={key}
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
