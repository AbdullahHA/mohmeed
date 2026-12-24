import React, { useMemo } from 'react';
import { SafeAreaView, View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import Text from '../components/Text';
import OfflineBar from '../components/OfflineBar';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useContent } from '../context/ContentContext';
import EmptyState from '../components/EmptyState';
import { PLACE_TYPE_LABELS } from '../data/places';
import type { RootStackParamList } from '../navigation/types';
import PlaceImage from '../components/PlaceImage';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function SavedPlacesScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { recommendedPlaceIds, toggleRecommended } = useAppState();
  const { places, destinations } = useContent();

  const savedPlaces = useMemo(
    () => places.filter((p) => recommendedPlaceIds.includes(p.id)),
    [places, recommendedPlaceIds]
  );
  const destinationName = (id: string) => destinations.find((d) => d.id === id)?.name;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>محفوظاتي</Text>
        <HeaderSpacer />
      </View>
      <OfflineBar />

      {savedPlaces.length === 0 ? (
        <EmptyState
          icon="heart-outline"
          title="ما حفظت أي مكان بعد"
          subtitle="اضغط على القلب بأي مكان عشان يظهر هنا."
          actionLabel="اكتشف أماكن"
          onAction={() => navigation.navigate('MainTabs', { screen: 'Discover' })}
        />
      ) : (
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
          {savedPlaces.map((place) => (
            <TouchableOpacity
              key={place.id}
              style={styles.row}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('PlaceDetail', { placeId: place.id })}
            >
              <PlaceImage source={place.image} placeType={place.type} style={styles.rowImage} />
              <View style={styles.rowBody}>
                <Text style={styles.rowTitle} numberOfLines={1}>{place.name}</Text>
                <Text style={styles.rowSubtitle} numberOfLines={1}>
                  {PLACE_TYPE_LABELS[place.type]} · {destinationName(place.destinationId) ?? ''}
                </Text>
                {place.rating > 0 ? (
                  <View style={styles.rowMeta}>
                    <Ionicons name="star" size={iconSize.xs} color={colors.accent} />
                    <Text style={styles.rowMetaText}>{place.rating.toFixed(1)}</Text>
                  </View>
                ) : null}
              </View>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => toggleRecommended(place.id)}
                hitSlop={12}
                accessibilityLabel="إزالة من المفضلة"
              >
                <Ionicons name="heart" size={iconSize.md} color={colors.heart} />
              </TouchableOpacity>
            </TouchableOpacity>
          ))}
      </ScrollView>
      )}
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
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  list: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.card,
    padding: spacing.md,
  },
  rowImage: { width: 56, height: 56, borderRadius: radius.md },
  rowBody: { flex: 1, gap: spacing.xs },
  rowTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  rowSubtitle: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right' },
  rowMeta: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs },
  rowMetaText: { color: colors.accentDark, fontSize: fontSize.base, fontWeight: '700' },
});
