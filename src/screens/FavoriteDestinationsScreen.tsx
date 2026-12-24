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
import { useRequireAccount } from '../hooks/useRequireAccount';
import type { RootStackParamList } from '../navigation/types';
import PlaceImage from '../components/PlaceImage';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function FavoriteDestinationsScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { destinations, cityOf, isHiddenCity } = useContent();
  const { favoriteDestinationIds, toggleFavoriteDestination } = useAppState();
  const { requireAccount } = useRequireAccount();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    // A favourite the dashboard hid stays on its owner's list.
    const hidden = favoriteDestinationIds.filter(isHiddenCity).flatMap((id) => cityOf(id) ?? []);
    const cities = [...destinations, ...hidden];
    if (!q) return cities;
    return cities.filter(
      (d) => d.name.toLowerCase().includes(q) || d.country.toLowerCase().includes(q)
    );
  }, [destinations, query, favoriteDestinationIds, isHiddenCity, cityOf]);

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>الوجهات المفضلة</Text>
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
        ListEmptyComponent={<Text style={styles.emptyText}>ما لقينا وجهة بهذا الاسم</Text>}
        renderItem={({ item }) => {
          const active = favoriteDestinationIds.includes(item.id);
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
                accessibilityLabel={active ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
                onPress={() => requireAccount('favoriteDestination', () => toggleFavoriteDestination(item.id))}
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
    marginBottom: spacing.md,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: fontSize.bodyLg, paddingVertical: spacing.sm + 2 },
  list: { padding: spacing.lg, paddingTop: 0, gap: spacing.md, paddingBottom: spacing.xxl },
  emptyText: { color: colors.textMuted, textAlign: 'center', marginTop: spacing.xxl },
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
