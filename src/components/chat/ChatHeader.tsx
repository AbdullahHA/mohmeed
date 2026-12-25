import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Text from '../Text';
import BackButton from '../BackButton';
import { PersonName } from '../TeamBadge';
import { fontSize, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';

type Props = {
  title: string;
  subtitle?: string;
  /** For the team's badge, in a chat with one person. */
  personId?: string;
  avatar?: React.ReactNode;
  /** Opens the person, the trip or the community. */
  onPress?: () => void;
  /** Header buttons, on the left. */
  children?: React.ReactNode;
};

/** The top of every conversation. */
export default function ChatHeader({ title, subtitle, personId, avatar, onPress, children }: Props) {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.header}>
      <BackButton onPress={() => navigation.goBack()} />
      <TouchableOpacity
        style={styles.who}
        activeOpacity={0.7}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : 'header'}
        accessibilityLabel={[title, subtitle].filter(Boolean).join('، ')}
        onPress={onPress}
      >
        {avatar}
        <View style={styles.text}>
          <PersonName userId={personId} style={styles.title} numberOfLines={1}>{title}</PersonName>
          {subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
      </TouchableOpacity>
      {children}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  who: { flex: 1, minHeight: 44, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  text: { flex: 1, alignItems: 'flex-end' },
  title: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
});
