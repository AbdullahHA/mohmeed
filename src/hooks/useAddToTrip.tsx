import React, { useEffect, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import AddToTripSheet from '../components/AddToTripSheet';
import AddedToast from '../components/AddedToast';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useRequireAccount } from './useRequireAccount';
import { Alert } from '../lib/alert';
import { supabase } from '../lib/supabase';
import { itemDayName } from '../lib/tripDates';
import { scheduleItem, type ChosenDay, type TripItem } from '../lib/tripItem';
import type { ItinerarySlot, Trip } from '../types';
import type { RootStackParamList } from '../navigation/types';

/** «أضف لرحلتي» for a place or an event: `open` it from the button, and put `sheet` at the end of the page. */
export function useAddToTrip() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { trips, addItineraryItem, removeItineraryItem } = useAppState();
  const { profile } = useAuth();
  const { requireAccount } = useRequireAccount();
  const [item, setItem] = useState<TripItem | null>(null);
  const [toast, setToast] = useState<{ tripId: string; tripTitle: string; itemId: string } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  // The new trip starts with its city, and it's added once the trip is saved.
  const startTrip = (adding: TripItem) => navigation.navigate('CreateTrip', { adding });

  const open = (chosen: TripItem) =>
    requireAccount('trip', () => {
      if (trips.length === 0) startTrip(chosen);
      else setItem(chosen);
    });

  const add = async (trip: Trip, day: ChosenDay, slot: ItinerarySlot | null, notifyGroup: boolean) => {
    if (!item) return;
    const created = await addItineraryItem(trip.id, scheduleItem(item, day, slot));
    setItem(null);
    if (!created) {
      Alert.alert('ما انضاف للجدول', 'تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    if (notifyGroup && profile) {
      await supabase.from('trip_messages').insert({
        trip_id: trip.id,
        from_id: profile.id,
        text: `أضاف ${item.title} للجدول${day.itemDate || day.dayNumber ? `، ${itemDayName(day.itemDate, day.dayNumber)}` : ''}`,
      });
    }
    setToast({ tripId: trip.id, tripTitle: trip.title, itemId: created.id });
  };

  const sheet = (
    <>
      <AddToTripSheet
        item={item}
        trips={trips}
        onClose={() => setItem(null)}
        onAdd={add}
        onNewTrip={() => {
          if (!item) return;
          setItem(null);
          startTrip(item);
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
