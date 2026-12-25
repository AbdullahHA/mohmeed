import React, { useEffect, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import AddToTripSheet, { type ChosenDay } from '../components/AddToTripSheet';
import AddedToast from '../components/AddedToast';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useRequireAccount } from './useRequireAccount';
import { Alert } from '../lib/alert';
import { formatClock, slotForTime } from '../lib/itineraryTime';
import { supabase } from '../lib/supabase';
import { itemDayName, toIsoDate } from '../lib/tripDates';
import type { ItinerarySlot, Trip } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Item = {
  title: string;
  placeId: string | null;
  /** Trips to this city are offered first. */
  cityName?: string;
  isRestaurant?: boolean;
  /** When it starts. Used when it's added to that same day without another time. */
  startsAt?: Date;
};

/** «أضف لرحلتي» for a place or an event: `open` it from the button, and put `sheet` at the end of the page. */
export function useAddToTrip() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { trips, addItineraryItem, removeItineraryItem } = useAppState();
  const { profile } = useAuth();
  const { requireAccount } = useRequireAccount();
  const [item, setItem] = useState<Item | null>(null);
  const [toast, setToast] = useState<{ tripId: string; tripTitle: string; itemId: string } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const open = (chosen: Item) =>
    requireAccount('trip', () => {
      if (trips.length === 0) navigation.navigate('CreateTrip');
      else setItem(chosen);
    });

  const add = async (trip: Trip, day: ChosenDay, slot: ItinerarySlot | null, notifyGroup: boolean) => {
    if (!item) return;
    const { title, placeId, startsAt } = item;
    const exact = !slot && startsAt && day.itemDate === toIsoDate(startsAt) ? startsAt : null;
    const created = await addItineraryItem(trip.id, {
      title,
      ...day,
      time: exact ? formatClock(exact) : null,
      slot: exact ? slotForTime(exact) : slot,
      placeId,
      kind: 'place',
    });
    setItem(null);
    if (!created) {
      Alert.alert('ما انضاف للجدول', 'تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    if (notifyGroup && profile) {
      await supabase.from('trip_messages').insert({
        trip_id: trip.id,
        from_id: profile.id,
        text: `أضاف ${title} للجدول${day.itemDate || day.dayNumber ? `، ${itemDayName(day.itemDate, day.dayNumber)}` : ''}`,
      });
    }
    setToast({ tripId: trip.id, tripTitle: trip.title, itemId: created.id });
  };

  const sheet = (
    <>
      <AddToTripSheet
        visible={!!item}
        placeName={item?.title ?? ''}
        cityName={item?.cityName}
        isRestaurant={!!item?.isRestaurant}
        trips={trips}
        onClose={() => setItem(null)}
        onAdd={add}
        onNewTrip={() => {
          setItem(null);
          navigation.navigate('CreateTrip');
        }}
      />
      {toast ? (
        <AddedToast
          tripTitle={toast.tripTitle}
          onUndo={() => {
            removeItineraryItem(toast.tripId, toast.itemId);
            setToast(null);
          }}
          onViewSchedule={() => {
            navigation.navigate('TripDetail', { tripId: toast.tripId }, { pop: true });
            setToast(null);
          }}
        />
      ) : null}
    </>
  );

  return { open, sheet };
}
