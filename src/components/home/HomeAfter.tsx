import React, { useEffect, useMemo, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import HomeRow from './HomeRow';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import { useRegion } from '../../context/RegionContext';
import { useTripMembers } from '../../hooks/useTripMembers';
import { supabase } from '../../lib/supabase';
import { findDestinationByName } from '../../lib/tripDestination';
import { formatAmount, openBalances, tripCurrency } from '../../lib/tripExpenses';
import type { Trip } from '../../types';
import type { RootStackParamList } from '../../navigation/types';

/** The days after a trip: its summary, who still owes, a photo, and a place to rate. */
export default function HomeAfter({ trip, onClose }: { trip: Trip; onClose: () => void }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { profile } = useAuth();
  const { currency: phoneCurrency } = useRegion();
  const { allDestinations, allPlaces } = useContent();
  const { nameOf } = useTripMembers(trip);
  const { symbol } = tripCurrency(trip, phoneCurrency);
  const balances = profile ? openBalances(trip, profile.id) : [];

  const placeIds = useMemo(() => [...new Set(trip.itinerary.flatMap((i) => (i.placeId ? [i.placeId] : [])))], [trip.itinerary]);
  const key = placeIds.join(',');
  /** Null until known, so a place already rated is never offered. */
  const [rated, setRated] = useState<string[] | null>(null);
  useEffect(() => {
    if (!profile || !key) return;
    let active = true;
    supabase
      .from('place_quick_ratings')
      .select('place_id')
      .eq('user_id', profile.id)
      .in('place_id', key.split(','))
      .then(({ data }) => {
        if (active && data) setRated(data.map((r: any) => r.place_id as string));
      });
    return () => {
      active = false;
    };
  }, [profile?.id, key]);
  const toRate = rated ? allPlaces.find((p) => placeIds.includes(p.id) && !rated.includes(p.id)) : undefined;

  const debt = ({ personId, net }: { personId: string; net: number }) => {
    const amount = `${formatAmount(Math.abs(net))} ${symbol}`;
    return net > 0 ? `${nameOf(personId)}: باقي لك ${amount}` : `${nameOf(personId)}: باقي عليك ${amount}`;
  };

  return (
    <>
      <HomeRow
        icon="images-outline"
        title={`كيف كانت ${trip.destination}؟`}
        subtitle="شوف ملخص رحلتك"
        onPress={() => navigation.navigate('TripSummary', { tripId: trip.id })}
        onClose={onClose}
      />
      {balances.length > 0 ? (
        <HomeRow
          icon="wallet-outline"
          title="باقي حساب ما تصفّى"
          subtitle={balances.slice(0, 3).map(debt).join('\n')}
          onPress={() => navigation.navigate('TripDetail', { tripId: trip.id, tab: 'budget' }, { pop: true })}
        />
      ) : null}
      <HomeRow
        icon="camera-outline"
        title="انشر صورة من الرحلة"
        onPress={() =>
          navigation.navigate('AddTravelPost', { destinationId: findDestinationByName(allDestinations, trip.destination)?.id })
        }
      />
      {toRate ? (
        <HomeRow
          icon="star-outline"
          title={`قيّم ${toRate.name}`}
          subtitle="رأيك يفيد اللي رايح بعدك"
          onPress={() => navigation.navigate('PlaceDetail', { placeId: toRate.id })}
        />
      ) : null}
    </>
  );
}
