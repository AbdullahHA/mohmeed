import React, { useEffect, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import AddedToast from '../components/AddedToast';
import AddToTripSheet from '../components/AddToTripSheet';
import type { Place } from '../data/places';
import { useAppState } from '../context/AppState';
import { Alert } from '../lib/alert';
import type { ItinerarySlot, Trip } from '../types';
import type { RootStackParamList } from '../navigation/types';
import { useRequireAccount } from './useRequireAccount';

const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/** «أضف لجدولي» for a place someone shared. Render `sheet` at the end of the screen. */
export function useAddPlaceToTrip() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { trips, addItineraryItem, removeItineraryItem } = useAppState();
  const { requireAccount } = useRequireAccount();
  const [place, setPlace] = useState<Place | null>(null);
  const [added, setAdded] = useState<{ trip: Trip; itemId: string } | null>(null);

  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(null), 5000);
    return () => clearTimeout(timer);
  }, [added]);

  const add = async (trip: Trip, day: string | null, slot: ItinerarySlot | null) => {
    if (!place) return;
    const item = await addItineraryItem(trip.id, {
      day: day ? WEEKDAYS[new Date(`${day}T00:00:00`).getDay()] : 'غير محدد',
      time: slot ?? '—',
      title: place.name,
      itemDate: day,
      slot,
      placeId: place.id,
      kind: 'place',
    });
    setPlace(null);
    if (item) setAdded({ trip, itemId: item.id });
    else Alert.alert('ما قدرنا نضيفه لجدولك', 'تأكد من الاتصال وحاول مرة ثانية.');
  };

  const open = (shared: Place) =>
    requireAccount('trip', () => (trips.length === 0 ? navigation.navigate('CreateTrip') : setPlace(shared)));

  const sheet = (
    <>
      <AddToTripSheet
        visible={!!place}
        placeName={place?.name ?? ''}
        isRestaurant={place?.type === 'food' || place?.type === 'cafe'}
        trips={trips}
        onClose={() => setPlace(null)}
        onAdd={add}
        onNewTrip={() => {
          setPlace(null);
          navigation.navigate('CreateTrip');
        }}
      />
      {added ? (
        <AddedToast
          tripTitle={added.trip.title}
          onUndo={() => {
            removeItineraryItem(added.trip.id, added.itemId);
            setAdded(null);
          }}
          onViewSchedule={() => {
            setAdded(null);
            navigation.navigate('TripDetail', { tripId: added.trip.id }, { pop: true });
          }}
        />
      ) : null}
    </>
  );

  return { open, sheet };
}
