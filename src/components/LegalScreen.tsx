import React, { useMemo } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
} from 'react-native';
import Text from './Text';
import BackButton, { HeaderSpacer } from './BackButton';
import { fontSize, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { LEGAL_UPDATED, type LegalSection } from '../data/legal';

type Props = {
  title: string;
  intro?: string;
  sections: LegalSection[];
  /** Shown after the last section. */
  footer?: React.ReactNode;
  onBack: () => void;
  /** Opened over the sign-in screen, where it closes rather than goes back. */
  asPanel?: boolean;
};

export default function LegalScreen({ title, intro, sections, footer, onBack, asPanel }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton icon={asPanel ? 'close' : 'back'} onPress={onBack} />
        <Text style={styles.headerTitle}>{title}</Text>
        <HeaderSpacer />
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {intro ? <Text style={styles.intro}>{intro}</Text> : null}
        {sections.map((section) => (
          <View key={section.heading} style={styles.section}>
            <Text style={styles.heading}>{section.heading}</Text>
            <Text style={styles.text}>{section.body}</Text>
          </View>
        ))}
        {footer}
        <Text style={styles.updated}>{LEGAL_UPDATED}</Text>
      </ScrollView>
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
  body: { padding: spacing.lg, paddingBottom: spacing.xxl },
  intro: { color: colors.textMuted, fontSize: fontSize.body, lineHeight: 21, textAlign: 'right', marginBottom: spacing.lg },
  section: { marginBottom: spacing.lg },
  heading: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right', marginBottom: spacing.xs },
  updated: { color: colors.textFaint, fontSize: fontSize.small, textAlign: 'center', marginTop: spacing.xl },
  text: { color: colors.textMuted, fontSize: fontSize.body, lineHeight: 21, textAlign: 'right' },
});
