import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import { useTheme } from '../../context/ThemeContext';
import { saveForAccount } from '../../lib/accountData';
import { Alert } from '../../lib/alert';
import { isItemOver, sortByTime } from '../../lib/itineraryTime';
import { supabase } from '../../lib/supabase';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import type { RootStackParamList } from '../../navigation/types';
import type { Trip } from '../../types';

/** After this a visit is too old to ask about. */
const ASK_FOR_DAYS = 14;
const skippedKey = (userId: string) => `yalla-nsafer:visits-not-rated:${userId}`;

/** «كيف كانت زيارة الحِجر؟» for the last place of the trip that's over and they
 * haven't rated. One each time the trip is opened, and never again for one they closed. */
export default function VisitRatingCard({ trip }: { trip: Trip }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { session } = useAuth();
  const myId = session?.user.id;
  const { places, reloadRatings } = useContent();
  // Null until it's known what they already rated or closed.
  const [settled, setSettled] = useState<string[] | null>(null);
  const [thanksFor, setThanksFor] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);
  const [saving, setSaving] = useState(false);

  const now = new Date();
  const visited = [
    ...new Set(
      sortByTime(trip.itinerary.filter((item) => item.placeId && isItemOver(item, now, ASK_FOR_DAYS)))
        .sort((a, b) => a.itemDate!.localeCompare(b.itemDate!))
        .reverse()
        .map((item) => item.placeId!)
    ),
  ];
  const visitedKey = visited.join(',');

  useEffect(() => {
    if (!myId || !visitedKey) return;
    let cancelled = false;
    Promise.all([
      supabase.from('place_quick_ratings').select('place_id').eq('user_id', myId).in('place_id', visitedKey.split(',')),
      AsyncStorage.getItem(skippedKey(myId)),
    ])
      .then(([{ data }, skipped]) => {
        if (!cancelled && data) setSettled([...data.map((r) => r.place_id as string), ...(skipped?.split(',') ?? [])]);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [myId, visitedKey]);

  if (!myId || !settled || closed) return null;
  const place = places.find((p) => p.id === (thanksFor ?? visited.find((id) => !settled.includes(id))));
  if (!place) return null;

  const close = async () => {
    setClosed(true);
    if (thanksFor) return;
    const skipped = (await AsyncStorage.getItem(skippedKey(myId)))?.split(',') ?? [];
    await saveForAccount(myId, skippedKey(myId), [...skipped, place.id].join(','));
  };

  const rate = async (stars: number) => {
    setSaving(true);
    const { error } = await supabase.from('place_quick_ratings').insert({ place_id: place.id, user_id: myId, stars, tags: [], note: null });
    setSaving(false);
    if (error) {
      Alert.alert('ما انحفظ تقييمك', 'تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    setSettled([...settled, place.id]);
    setThanksFor(place.id);
    void reloadRatings();
  };

  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <Text style={styles.title}>{thanksFor ? 'شكرًا، انحفظ تقييمك' : `كيف كانت زيارة ${place.name}؟`}</Text>
        <TouchableOpacity hitSlop={12} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="إغلاق" onPress={close}>
          <Ionicons name="close" size={iconSize.md} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
      {thanksFor ? (
        <TouchableOpacity
          style={styles.write}
          activeOpacity={0.7}
          accessibilityRole="button"
          onPress={() => {
            setClosed(true);
            navigation.navigate('PlaceDetail', { placeId: place.id });
          }}
        >
          <Text style={styles.writeText}>اكتب رأيك</Text>
        </TouchableOpacity>
      ) : (
        <View style={styles.stars}>
          {[1, 2, 3, 4, 5].map((stars) => (
            <TouchableOpacity
              key={stars}
              style={styles.star}
              activeOpacity={0.6}
              accessibilityRole="button"
              accessibilityLabel={`${stars} من 5`}
              disabled={saving}
              onPress={() => rate(stars)}
            >
              <Ionicons name="star-outline" size={iconSize.xl} color={colors.accentDark} />
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    padding: spacing.md,
    marginTop: spacing.md,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  top: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1, color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  stars: { flexDirection: 'row-reverse', justifyContent: 'center', gap: spacing.xs, marginTop: spacing.sm },
  star: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  write: { minHeight: 44, justifyContent: 'center' },
  writeText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
});
