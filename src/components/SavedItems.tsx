import React, { useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from './Text';
import EmptyState from './EmptyState';
import PlaceImage from './PlaceImage';
import SegmentedTabs from './SegmentedTabs';
import useSavedItems, { type SavedItem } from '../hooks/useSavedItems';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import type { RootStackParamList } from '../navigation/types';

type Kind = 'all' | SavedItem['kind'];

/** «محفوظاتي»: every city and place with a heart on it, in one list. */
export default function SavedItems() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const items = useSavedItems();
  const [kind, setKind] = useState<Kind>('all');

  const count = (k: SavedItem['kind']) => items.filter((item) => item.kind === k).length;
  const shown = kind === 'all' ? items : items.filter((item) => item.kind === kind);

  const open = (item: SavedItem) => {
    if (item.placeId) navigation.navigate('PlaceDetail', { placeId: item.placeId });
    else if (item.destinationId) navigation.navigate('DestinationDetail', { destinationId: item.destinationId });
  };

  if (items.length === 0) {
    return (
      <EmptyState
        icon="heart-outline"
        title="ما حفظت شي للحين"
        subtitle="اضغط القلب على أي مدينة أو مكان، وتلقاه هنا."
        actionLabel="اكتشف"
        onAction={() => navigation.navigate('MainTabs', { screen: 'Discover' })}
      />
    );
  }

  return (
    <View style={styles.wrap}>
      <SegmentedTabs
        tabs={[
          { key: 'all', label: 'الكل', count: items.length },
          { key: 'city', label: 'مدن', count: count('city') },
          { key: 'place', label: 'أماكن', count: count('place') },
        ]}
        value={kind}
        onChange={setKind}
      />
      {shown.length === 0 ? (
        <Text style={styles.none}>{kind === 'city' ? 'ما حفظت مدن للحين' : 'ما حفظت أماكن للحين'}</Text>
      ) : null}
      {shown.map((item) => (
        <TouchableOpacity
          key={item.key}
          style={styles.row}
          activeOpacity={0.85}
          accessibilityRole="button"
          disabled={!item.placeId && !item.destinationId}
          onPress={() => open(item)}
        >
          {item.image ? (
            <PlaceImage source={item.image} destinationId={item.destinationId} placeType={item.placeType} style={styles.photo} />
          ) : (
            <View style={[styles.photo, styles.noPhoto]}>
              <Ionicons name="location" size={iconSize.lg} color={colors.primaryInk} />
            </View>
          )}
          <View style={styles.words}>
            <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
            <Text style={styles.subtitle} numberOfLines={1}>{item.subtitle}</Text>
          </View>
          <TouchableOpacity
            style={styles.heart}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`إزالة ${item.title} من محفوظاتي`}
            onPress={item.remove}
          >
            <Ionicons name="heart" size={iconSize.lg} color={colors.heart} />
          </TouchableOpacity>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  wrap: { gap: spacing.sm },
  none: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center', paddingVertical: spacing.xl },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.card,
    paddingVertical: spacing.sm,
    paddingRight: spacing.md,
    paddingLeft: spacing.xs,
  },
  photo: { width: 56, height: 56, borderRadius: radius.md },
  noPhoto: { backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
  heart: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
