import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import type { RootStackParamList } from '../../navigation/types';

/** Four buttons, always the same ones in the same places. */
export default function HomeQuickActions() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const actions: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }[] = [
    { icon: 'airplane', label: 'خطط رحلة', onPress: () => navigation.navigate('CreateTrip') },
    { icon: 'flame', label: 'الأكثر طلبًا', onPress: () => navigation.navigate('Trending') },
    { icon: 'ticket', label: 'رمز دعوة', onPress: () => navigation.navigate('JoinTrip') },
    {
      icon: 'people',
      label: 'المجتمعات',
      onPress: () => navigation.navigate('MainTabs', { screen: 'Chat', params: { filter: 'communities' } }),
    },
  ];
  return (
    <View style={styles.row}>
      {actions.map(({ icon, label, onPress }) => (
        <TouchableOpacity key={label} style={styles.item} activeOpacity={0.85} accessibilityRole="button" onPress={onPress}>
          <View style={styles.icon}>
            <Ionicons name={icon} size={iconSize.lg} color={colors.primaryInk} />
          </View>
          <Text style={styles.label}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  row: { flexDirection: 'row-reverse', marginHorizontal: spacing.lg, marginBottom: spacing.xl, gap: spacing.sm },
  item: { flex: 1, alignItems: 'center', gap: spacing.xs },
  icon: { width: 56, height: 56, borderRadius: radius.card, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  label: { color: colors.text, fontSize: fontSize.small, fontWeight: '600', textAlign: 'center' },
});
