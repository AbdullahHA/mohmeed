import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import PersonAvatar from '../PersonAvatar';
import { fontSize, iconSize, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { CITIES, COUNTRIES, countOf, FOLLOWERS } from '../../lib/arabicCount';
import { firstName } from '../../lib/firstName';
import type { TravelStats } from '../../lib/travelStats';
import type { ProfileHead } from '../../types';
import type { RootStackParamList } from '../../navigation/types';

/** «نورة وفهد»، «نورة وفهد و3 غيرهم» */
function namesOf(friends: { name: string }[]): string {
  const first = friends.slice(0, 2).map((f) => firstName(f.name)).join(' و');
  return friends.length > 2 ? `${first} و${friends.length - 2} غيرهم` : first;
}

type Props = {
  head: ProfileHead;
  /** Null when the cities are private. */
  stats: TravelStats | null;
  /** Names of the cities we've both been to. */
  sharedCities: string[];
  onPassport: () => void;
};

/** Under someone's bio: how much they travel, who follows them, and what we have in common. */
export default function PersonFacts({ head, stats, sharedCities, onPassport }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const travelled = stats ? (stats.citiesCount > 0 ? countOf(stats.citiesCount, CITIES) : stats.countriesCount > 0 ? countOf(stats.countriesCount, COUNTRIES) : null) : null;
  const list = (mode: 'followers' | 'following') => () => navigation.push('FollowList', { userId: head.id, mode });
  const facts: { text: string; lock?: boolean; onPress: () => void }[] = [
    ...(travelled ? [{ text: travelled, onPress: onPassport }] : stats ? [] : [{ text: 'المدن خاصة', lock: true, onPress: onPassport }]),
    ...(head.followers > 0 ? [{ text: countOf(head.followers, FOLLOWERS), onPress: list('followers') }] : []),
    ...(head.following > 0 ? [{ text: `يتابع ${head.following.toLocaleString('en-US')}`, onPress: list('following') }] : []),
  ];

  const { mutualFriends, mutualCommunities } = head;
  const community = mutualCommunities[0];
  const shared = [
    mutualFriends.length > 0 ? `${mutualFriends.length > 1 ? 'أصدقاء مشتركين' : 'صديق مشترك'}: ${namesOf(mutualFriends)}` : null,
    sharedCities.length > 0 ? `زرتوا ${sharedCities.slice(0, 2).join(' و')} كلكم` : null,
    community ? `بنفس ${community.startsWith('مجتمع') ? '' : 'مجتمع '}${community}` : null,
  ].filter(Boolean);

  return (
    <>
      {facts.length > 0 ? (
        <View style={styles.row}>
          {facts.map(({ text, lock, onPress }, i) => (
            <React.Fragment key={text}>
              {i > 0 ? <Text style={styles.dot}>·</Text> : null}
              <TouchableOpacity style={styles.fact} activeOpacity={0.6} hitSlop={spacing.xs} accessibilityRole="button" onPress={onPress}>
                {lock ? <Ionicons name="lock-closed" size={iconSize.xs} color={colors.textMuted} /> : null}
                <Text style={styles.factText}>{text}</Text>
              </TouchableOpacity>
            </React.Fragment>
          ))}
        </View>
      ) : null}
      {shared.length > 0 ? (
        <View style={styles.shared}>
          {mutualFriends.length > 0 ? (
            <View style={styles.faces} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              {mutualFriends.slice(0, 2).map((friend, i) => (
                <PersonAvatar key={friend.id} avatarUrl={friend.avatarUrl} name={friend.name} size={24} style={i > 0 ? styles.secondFace : undefined} />
              ))}
            </View>
          ) : null}
          <Text style={styles.sharedText}>{shared.join(' · ')}</Text>
        </View>
      ) : null}
    </>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  row: { flexDirection: 'row-reverse', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  fact: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs, minHeight: 44 },
  factText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  dot: { color: colors.textFaint, fontSize: fontSize.body },
  shared: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },
  faces: { flexDirection: 'row-reverse' },
  secondFace: { marginRight: -spacing.sm },
  sharedText: { flex: 1, color: colors.primaryInk, fontSize: fontSize.small, fontWeight: '600', textAlign: 'right' },
});
