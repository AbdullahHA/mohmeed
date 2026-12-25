import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from './Text';
import { useSuggestPlace } from './EmptyCity';
import { useAppState } from '../context/AppState';
import { useTheme } from '../context/ThemeContext';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';

type Props = {
  title: string;
  subtitle: string;
  /** What سند is asked. */
  question: string;
  /** What the suggestion page starts with. */
  suggest?: { name?: string; city?: string };
  /** Before leaving for either one. */
  onLeave?: () => void;
};

/** No place matched: ask سند, or suggest it. */
export default function NothingFound({ title, subtitle, question, suggest, onLeave }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { sendGuideMessage } = useAppState();
  const suggestPlace = useSuggestPlace();
  return (
    <View style={styles.wrap}>
      <Ionicons name="search-outline" size={iconSize.xl} color={colors.primaryInk} />
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>
      <TouchableOpacity
        style={[styles.button, styles.ask]}
        activeOpacity={0.85}
        accessibilityRole="button"
        onPress={() => {
          onLeave?.();
          sendGuideMessage(question);
          navigation.navigate('GuideChat');
        }}
      >
        <Ionicons name="sparkles" size={iconSize.sm} color={colors.textOnPrimary} />
        <Text style={styles.askText}>اسأل سند</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.button, styles.suggest]}
        activeOpacity={0.85}
        accessibilityRole="button"
        onPress={() => {
          onLeave?.();
          suggestPlace(suggest);
        }}
      >
        <Text style={styles.suggestText}>اقترح مكان</Text>
      </TouchableOpacity>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  wrap: { alignItems: 'center', paddingHorizontal: spacing.xl, paddingVertical: spacing.xl, gap: spacing.sm },
  title: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'center' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center', marginBottom: spacing.sm },
  button: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 44,
    minWidth: 200,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  ask: { backgroundColor: colors.primary },
  askText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
  suggest: { borderColor: colors.border, backgroundColor: colors.surface },
  suggestText: { color: colors.primaryInk, fontSize: fontSize.bodyLg, fontWeight: '700' },
});
