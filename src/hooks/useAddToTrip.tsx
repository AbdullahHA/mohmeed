import React, { useEffect, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import AddToTripSheet from '../components/AddToTripSheet';
import AddedToast from '../components/AddedToast';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useRequireAccount } from './useRequireAccount';
import { Alert } from '../lib/alert';
import { formatClock, slotForTime } from '../lib/itineraryTime';
import { supabase } from '../lib/supabase';
import { toIsoDate } from '../lib/tripDates';
import type { ItinerarySlot, Trip } from '../types';
import type { RootStackParamList } from '../navigation/types';

const WEEKDAY = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

type Item = {
  title: string;
  placeId: string | null;
  isRestaurant?: boolean;
  /** When it starts. Used when it's added to that same day without another time. */
  startsAt?: Date;
};

/** «أضف لرحلتي» for a place or an event: `open` goes on the button, `sheet` at the end of the page. */
export function useAddToTrip({ title, placeId, isRestaurant = false, startsAt }: Item) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { trips, addItineraryItem, removeItineraryItem } = useAppState();
  const { profile } = useAuth();
  const { requireAccount } = useRequireAccount();
  const [visible, setVisible] = useState(false);
  const [toast, setToast] = useState<{ tripId: string; tripTitle: string; itemId: string } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const open = () =>
    requireAccount('trip', () => {
      if (trips.length === 0) navigation.navigate('CreateTrip');
      else setVisible(true);
    });

  const add = async (trip: Trip, day: string | null, slot: ItinerarySlot | null, notifyGroup: boolean) => {
    const dayLabel = day ? WEEKDAY[new Date(`${day}T00:00:00`).getDay()] : 'غير محدد';
    const exact = !slot && startsAt && day === toIsoDate(startsAt) ? startsAt : null;
    const created = await addItineraryItem(trip.id, {
      day: dayLabel,
      time: exact ? formatClock(exact) : slot ?? '—',
      title,
      itemDate: day,
      slot: exact ? slotForTime(exact) : slot,
      placeId,
      kind: 'place',
    });
    setVisible(false);
    if (!created) {
      Alert.alert('ما انضاف للجدول', 'تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    if (notifyGroup && profile) {
      await supabase.from('trip_messages').insert({
        trip_id: trip.id,
        from_id: profile.id,
        text: `أضاف ${title} للجدول${day ? `، ${dayLabel}` : ''}`,
      });
    }
    setToast({ tripId: trip.id, tripTitle: trip.title, itemId: created.id });
  };

  const sheet = (
    <>
      <AddToTripSheet
        visible={visible}
        placeName={title}
        isRestaurant={isRestaurant}
        trips={trips}
        onClose={() => setVisible(false)}
        onAdd={add}
        onNewTrip={() => {
          setVisible(false);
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
