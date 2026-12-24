import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from './Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import type { RootStackParamList } from '../navigation/types';

/** Opens «رحلات جاهزة», from My trips and from the profile. */
export default function ReadyTripsCard() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.85}
      accessibilityRole="button"
      onPress={() => navigation.navigate('ReadyTrips')}
    >
      <View style={styles.icon}>
        <Ionicons name="compass-outline" size={iconSize.md} color={colors.primaryInk} />
      </View>
      <View style={styles.text}>
        <Text style={styles.title}>رحلات جاهزة</Text>
        <Text style={styles.subtitle}>من فريقنا ومن المسافرين، انسخ اللي يعجبك وعدّل عليه</Text>
      </View>
      <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1 },
  title: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
});
