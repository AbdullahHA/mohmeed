import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import type { RootStackParamList } from '../../navigation/types';

/** For someone with no trip ahead: what the app is for, and the two ways to start. */
export default function HomeWelcome({ isNew }: { isNew: boolean }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{isNew ? 'سفرتك مع ربعك، بمكان واحد' : 'وين الرحلة الجاية؟'}</Text>
      <Text style={styles.subtitle}>جدول واحد، ومين دفع، ومتى نسافر</Text>
      <TouchableOpacity style={[styles.button, styles.main]} activeOpacity={0.85} accessibilityRole="button" onPress={() => navigation.navigate('CreateTrip')}>
        <Ionicons name="add" size={iconSize.md} color={colors.textOnPrimary} />
        <Text style={[styles.label, { color: colors.textOnPrimary }]}>{isNew ? 'خطط رحلتك الأولى' : 'خطط رحلتك الجاية'}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={[styles.button, styles.code]} activeOpacity={0.85} accessibilityRole="button" onPress={() => navigation.navigate('JoinTrip')}>
        <Text style={[styles.label, { color: colors.primaryInk }]}>وصلتني دعوة، عندي رمز</Text>
      </TouchableOpacity>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  wrap: { marginHorizontal: spacing.lg, marginBottom: spacing.xl, gap: spacing.sm },
  title: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right', marginBottom: spacing.sm },
  button: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 50,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
  },
  main: { backgroundColor: colors.primary },
  code: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primary },
  label: { fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'center' },
});
