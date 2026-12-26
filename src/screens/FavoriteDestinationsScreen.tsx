import React, { useMemo, useState } from 'react';
import { SafeAreaView, View, StyleSheet, FlatList, TouchableOpacity, TextInput, KeyboardAvoidingView, Platform } from 'react-native';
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
import { useSavedCities } from '../hooks/useSavedItems';
import { Alert } from '../lib/alert';
import { storePendingHeart } from '../lib/pendingDeepLink';
import { matchesSearch } from '../lib/search';
import { useRequireAccount } from '../hooks/useRequireAccount';
import type { RootStackParamList } from '../navigation/types';
import PlaceImage from '../components/PlaceImage';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function FavoriteDestinationsScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { destinations, cityOf, isHiddenCity } = useContent();
  const { favoriteDestinationIds, addWishlistItem } = useAppState();
  const savedCities = useSavedCities();
  const { requireAccount } = useRequireAccount();
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    // A favourite the dashboard hid stays on its owner's list.
    const hidden = favoriteDestinationIds.filter(isHiddenCity).flatMap((id) => cityOf(id) ?? []);
    const cities = [...destinations, ...hidden];
    return cities.filter((d) => matchesSearch(query, d.name, d.country));
  }, [destinations, query, favoriteDestinationIds, isHiddenCity, cityOf]);

  // Anywhere in the world can be saved, even where the app has no page for it.
  const saveTyped = async () => {
    if (saving) return;
    setSaving(true);
    const ok = await addWishlistItem(query);
    setSaving(false);
    if (!ok) Alert.alert('ما انحفظت', 'تأكد من الاتصال وحاول مرة ثانية');
    else navigation.goBack();
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>أضف مدينة</Text>
        <HeaderSpacer />
      </View>
      <OfflineBar />

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={iconSize.sm} color={colors.textFaint} />
        <TextInput
          style={styles.searchInput}
          placeholder="ابحث عن دولة أو مدينة..."
          placeholderTextColor={colors.textFaint}
          value={query}
          onChangeText={setQuery}
          textAlign="right"
          clearButtonMode="while-editing"
        />
      </View>

      <FlatList
        keyboardShouldPersistTaps="handled"
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyText}>ما عندنا صفحة لـ«{query.trim()}»، وتقدر تحفظ اسمها.</Text>
            <TouchableOpacity
              style={styles.saveTyped}
              activeOpacity={0.85}
              accessibilityRole="button"
              disabled={saving}
              onPress={() => requireAccount('favoriteDestination', saveTyped, () => storePendingHeart({ kind: 'typed', name: query }))}
            >
              <Ionicons name="heart" size={iconSize.md} color={colors.textOnPrimary} />
              <Text style={styles.saveTypedText}>احفظها في محفوظاتي</Text>
            </TouchableOpacity>
          </View>
        }
        renderItem={({ item }) => {
          const active = savedCities.isSaved(item);
          return (
            <TouchableOpacity
              style={styles.row}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('DestinationDetail', { destinationId: item.id })}
            >
              <PlaceImage source={item.image} destinationId={item.id} style={styles.rowImage} />
              <View style={styles.rowBody}>
                <Text style={styles.rowTitle} numberOfLines={1}>{item.name}</Text>
                <Text style={styles.rowSubtitle} numberOfLines={1}>{item.country}</Text>
              </View>
              <TouchableOpacity
                activeOpacity={0.7}
                hitSlop={10}
                accessibilityLabel={active ? 'إزالة من محفوظاتي' : 'احفظ في محفوظاتي'}
                onPress={() =>
                  requireAccount('favoriteDestination', () => savedCities.toggle(item), () => storePendingHeart({ kind: 'city', id: item.id }))
                }
              >
                <Ionicons name={active ? 'heart' : 'heart-outline'} size={iconSize.lg} color={colors.heart} />
              </TouchableOpacity>
            </TouchableOpacity>
          );
        }}
      />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { flex: 1, color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'center' },
  searchWrap: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.button,
    paddingHorizontal: spacing.lg,
    marginHorizontal: spacing.lg,
    marginVertical: spacing.md,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: fontSize.bodyLg, paddingVertical: spacing.sm + 2 },
  list: { padding: spacing.lg, paddingTop: 0, gap: spacing.md, paddingBottom: spacing.xxl },
  emptyWrap: { alignItems: 'center', gap: spacing.lg, marginTop: spacing.xxl },
  emptyText: { color: colors.textMuted, fontSize: fontSize.subtitle, textAlign: 'center' },
  saveTyped: {
    minHeight: 50,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
  },
  saveTypedText: { color: colors.textOnPrimary, fontSize: fontSize.subtitle, fontWeight: '700' },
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
  rowBody: { flex: 1, gap: 3 },
  rowTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  rowSubtitle: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right' },
});
