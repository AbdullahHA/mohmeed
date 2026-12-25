import React, { useEffect, useMemo, useState } from 'react';
import { Linking, SafeAreaView, View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { EventImage } from '../components/EventRow';
import NotFound from '../components/NotFound';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import { useTheme } from '../context/ThemeContext';
import { timeZoneOf } from '../data/destinations';
import { useAddToTrip } from '../hooks/useAddToTrip';
import { Alert } from '../lib/alert';
import { eventDays, eventHours, eventLocalStart, eventPrice, type EventRow } from '../lib/events';
import { openLink } from '../lib/openLink';
import { refreshPushToken } from '../lib/pushNotifications';
import { cancelEventReminder, eventReminderTime, hasEventReminder, remindAboutEvent } from '../lib/smartReminders';
import { supabase } from '../lib/supabase';
import { findDestinationByName } from '../lib/tripDestination';
import { getMapsUrl } from '../utils/place';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';

const AUDIENCE_LABEL: Record<EventRow['audience'], string | null> = {
  public: null,
  internal: 'داخلي',
  kids: 'للأطفال',
  women_only: 'نساء فقط',
};

export default function EventDetailScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { eventId } = useRoute<RouteProp<RootStackParamList, 'EventDetail'>>().params;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { session } = useAuth();
  const myId = session?.user.id;
  const { destinations, places } = useContent();
  const [event, setEvent] = useState<EventRow | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [reminded, setReminded] = useState(false);
  const [settingReminder, setSettingReminder] = useState(false);

  const city = findDestinationByName(destinations, event?.city ?? '');
  const timeZone = timeZoneOf(city);
  const addToTrip = useAddToTrip();

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    supabase
      .from('events')
      .select('*')
      .eq('id', eventId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        setEvent(data);
        setStatus(error ? 'failed' : data ? 'ready' : 'missing');
      });
    hasEventReminder(eventId)
      .then((has) => !cancelled && setReminded(has))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [eventId, attempt]);

  if (!event) {
    return (
      <NotFound
        title={status === 'failed' ? 'ما قدرنا نحمّلها' : 'ما لقينا هذي الفعالية'}
        subtitle={status === 'failed' ? 'تأكد من الاتصال وحاول مرة ثانية.' : undefined}
        loading={status === 'loading'}
        onRetry={status === 'failed' ? () => setAttempt((n) => n + 1) : undefined}
      />
    );
  }

  const ended = Date.now() > Date.parse(event.ends_at);
  const isOn = !ended && Date.now() >= Date.parse(event.starts_at);
  const canRemind = reminded || eventReminderTime(event.starts_at) !== null;
  const days = eventDays(event.starts_at, event.ends_at, timeZone);
  const hours = eventHours(event.starts_at, event.ends_at, timeZone);
  const price = eventPrice(event.price_from);
  const audience = AUDIENCE_LABEL[event.audience];
  const place = places.find((p) => p.id === event.place_id);

  const toggleReminder = async () => {
    setSettingReminder(true);
    if (reminded) {
      await cancelEventReminder(event.id);
      setReminded(false);
    } else {
      const result = await remindAboutEvent({
        id: event.id,
        name: event.name,
        startsAt: event.starts_at,
        about: [event.city, hours].filter(Boolean).join('، '),
      });
      if (result === 'set') {
        setReminded(true);
        if (myId) refreshPushToken(myId).catch(() => {});
      } else if (result === 'denied') {
        Alert.alert('فعّل الإشعارات عشان نذكّرك', 'الإشعارات مقفلة عن التطبيق. افتحها من إعدادات جوالك.', [
          { text: 'مو الحين', style: 'cancel' },
          { text: 'افتح الإعدادات', onPress: () => void Linking.openSettings().catch(() => {}) },
        ]);
      } else {
        Alert.alert('ما انحفظ التذكير', 'حاول مرة ثانية بعد شوي.');
      }
      if (result !== 'set') {
        setSettingReminder(false);
        return;
      }
    }
    setSettingReminder(false);
    // Only a count for the team. The reminder itself is on the phone.
    if (myId) {
      const interests = supabase.from('event_interests');
      await (reminded
        ? interests.delete().eq('event_id', event.id).eq('user_id', myId)
        : interests.upsert({ event_id: event.id, user_id: myId }, { ignoreDuplicates: true }));
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>الفعالية</Text>
        <HeaderSpacer />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
        <View style={styles.photo}>
          <EventImage event={event} style={styles.photoFill} />
          <View style={styles.shade} />
          {ended || isOn ? (
            <View style={styles.tag}>
              <Text style={styles.tagText}>{ended ? 'خلصت' : 'شغّالة الحين'}</Text>
            </View>
          ) : null}
          <Text style={styles.name}>{event.name}</Text>
          <Text style={styles.about}>{[event.city, event.category, audience].filter(Boolean).join(' · ')}</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.row}>
            <Ionicons name="calendar-outline" size={iconSize.md} color={colors.primaryInk} />
            <View style={styles.words}>
              <Text style={styles.main}>{days}</Text>
              {hours ? <Text style={styles.more}>{hours}</Text> : null}
            </View>
          </View>
          <View style={[styles.row, styles.divided]}>
            <Ionicons name="location-outline" size={iconSize.md} color={colors.primaryInk} />
            <View style={styles.words}>
              <Text style={styles.main}>{place?.name ?? event.city}</Text>
              {place ? (
                <TouchableOpacity hitSlop={12} activeOpacity={0.7} accessibilityRole="button" onPress={() => openLink(getMapsUrl(place.coordinate))}>
                  <Text style={styles.link}>افتح الاتجاهات</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
          {price ? (
            <View style={[styles.row, styles.divided]}>
              <Ionicons name="pricetag-outline" size={iconSize.md} color={colors.primaryInk} />
              <View style={styles.words}>
                <Text style={styles.main}>{price}</Text>
                <Text style={styles.more}>السعر النهائي والحجز بالموقع الرسمي</Text>
              </View>
            </View>
          ) : null}
        </View>

        {ended ? null : (
          <TouchableOpacity style={styles.primary} activeOpacity={0.85} accessibilityRole="button" onPress={() =>
              addToTrip.open({
                title: event.name,
                placeId: event.place_id,
                cityName: city?.name,
                startsAt: eventHours(event.starts_at, event.ends_at, timeZone) ? eventLocalStart(event.starts_at, timeZone) : undefined,
              })
            }>
            <Ionicons name="add" size={iconSize.md} color={colors.textOnPrimary} />
            <Text style={styles.primaryText}>أضفها لرحلتي</Text>
          </TouchableOpacity>
        )}
        {!ended && canRemind ? (
          <TouchableOpacity
            style={[styles.secondary, reminded && styles.secondaryOn]}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityState={{ selected: reminded }}
            disabled={settingReminder}
            onPress={toggleReminder}
          >
            <Ionicons name={reminded ? 'notifications' : 'notifications-outline'} size={iconSize.sm} color={colors.primaryInk} />
            <Text style={styles.link}>{reminded ? 'بنذكّرك قبلها بيوم. اضغط للإلغاء' : 'ذكّرني قبلها بيوم'}</Text>
          </TouchableOpacity>
        ) : null}
        {event.official_url ? (
          <TouchableOpacity style={styles.secondary} activeOpacity={0.85} accessibilityRole="button" onPress={() => openLink(event.official_url!)}>
            <Ionicons name="open-outline" size={iconSize.sm} color={colors.primaryInk} />
            <Text style={styles.link}>الموقع الرسمي</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
      {addToTrip.sheet}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', flex: 1, textAlign: 'center' },
  body: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  photo: {
    minHeight: 200,
    justifyContent: 'flex-end',
    padding: spacing.lg,
    borderRadius: radius.card,
    overflow: 'hidden',
    backgroundColor: colors.surfaceAlt,
  },
  // A bundled photo keeps its own size without the width and height.
  photoFill: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(8,20,45,0.45)' },
  tag: {
    alignSelf: 'flex-end',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    marginBottom: spacing.sm,
    borderRadius: radius.tag,
    backgroundColor: colors.accentSoft,
  },
  tagText: { color: colors.accentDark, fontSize: fontSize.base, fontWeight: '700' },
  name: { color: '#fff', fontSize: fontSize.title, fontWeight: '700', textAlign: 'right' },
  about: { color: '#fff', fontSize: fontSize.body, textAlign: 'right' },
  card: {
    paddingHorizontal: spacing.lg,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  divided: { borderTopWidth: 1, borderTopColor: colors.border },
  words: { flex: 1, gap: spacing.xs },
  main: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  more: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
  link: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  primary: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 48,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  primaryText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
  secondary: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  secondaryOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
});
