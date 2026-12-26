import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useAppState } from '../../context/AppState';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import { useRegion } from '../../context/RegionContext';
import useSavedItems from '../../hooks/useSavedItems';
import { countOf, DOCUMENTS, FRIENDS, SAVED, REQUESTS } from '../../lib/arabicCount';
import { getUrgentPersonalDocuments, tripsAbroad } from '../../lib/personalDocuments';
import { formatAmount, walletTotals } from '../../lib/tripExpenses';
import type { RootStackParamList } from '../../navigation/types';

type Tile = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  status: string;
  ink: string;
  soft: string;
  onPress: () => void;
};

/** The four things a person keeps here, each with what's waiting in it. */
export default function ProfileTiles() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { trips, personalDocuments, friends, incomingRequests } = useAppState();
  const { allDestinations } = useContent();
  const { profile } = useAuth();
  const { currency } = useRegion();
  const saved = useSavedItems().length;

  const urgent = getUrgentPersonalDocuments(personalDocuments, tripsAbroad(trips, allDestinations)).length;
  const totals = useMemo(() => walletTotals(trips, profile?.id, currency), [trips, profile?.id, currency]);
  // With more than one amount there's no single number to show.
  const amounts = totals.flatMap(({ currency: { symbol }, owedToMe, owedByMe }) => [
    ...(owedToMe > 0 ? [`لك ${formatAmount(owedToMe)} ${symbol}`] : []),
    ...(owedByMe > 0 ? [`عليك ${formatAmount(owedByMe)} ${symbol}`] : []),
  ]);
  const wallet = amounts.length === 0 ? 'كل شي متوازن' : amounts.length > 1 ? 'فيها مبالغ تنتظرك' : amounts[0];

  const tiles: Tile[] = [
    {
      icon: 'heart-outline',
      label: 'محفوظاتي',
      status: saved ? countOf(saved, SAVED) : 'مدن وأماكن تعجبك',
      ink: colors.accentDark,
      soft: colors.accentSoft,
      onPress: () => navigation.navigate('SavedPlaces'),
    },
    {
      icon: 'wallet-outline',
      label: 'محفظتي',
      status: wallet,
      ink: colors.successDark,
      soft: colors.successSoft,
      onPress: () => navigation.navigate('Wallet'),
    },
    {
      icon: 'document-text-outline',
      label: 'وثائقي',
      status: urgent ? 'فيها وثيقة تحتاج تجديد' : personalDocuments.length ? countOf(personalDocuments.length, DOCUMENTS) : 'جوازك وتأشيراتك',
      ink: urgent ? colors.redDark : colors.primaryInk,
      soft: urgent ? colors.redSoft : colors.primarySoft,
      onPress: () => navigation.navigate('PersonalDocuments'),
    },
    {
      icon: 'people-outline',
      label: 'أصدقائي',
      status: incomingRequests.length ? countOf(incomingRequests.length, REQUESTS) : friends.length ? countOf(friends.length, FRIENDS) : 'أضف أول صديق',
      ink: colors.primaryInk,
      soft: colors.primarySoft,
      onPress: () => navigation.navigate('Friends'),
    },
  ];

  return (
    <View style={styles.grid}>
      {tiles.map((tile) => (
        <TouchableOpacity
          key={tile.label}
          style={styles.tile}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={`${tile.label}، ${tile.status}`}
          onPress={tile.onPress}
        >
          <View style={[styles.icon, { backgroundColor: tile.soft }]}>
            <Ionicons name={tile.icon} size={iconSize.md} color={tile.ink} />
          </View>
          <View style={styles.text}>
            <Text style={styles.label}>{tile.label}</Text>
            <Text style={[styles.status, tile.ink === colors.redDark && { color: colors.redDark }]}>{tile.status}</Text>
          </View>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  grid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  tile: {
    // Two in a row, and one when large text needs the room.
    flexGrow: 1,
    flexBasis: '45%',
    minWidth: 150,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  icon: { width: 38, height: 38, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
  label: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  status: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
});
