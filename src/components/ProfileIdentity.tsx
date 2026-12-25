import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import TeamBadge from './TeamBadge';
import PersonAvatar from './PersonAvatar';
import CopyProfileLink from './CopyProfileLink';
import RoleBadge from './RoleBadge';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

type Props = {
  userId?: string | null;
  avatarUrl?: string | null;
  name: string;
  username?: string;
  isGuide?: boolean;
  level?: string | null;
  /** The city a local expert knows. */
  expertCity?: string | null;
  interests?: string[];
  bio?: string | null;
  meta?: { icon: keyof typeof Ionicons.glyphMap; text: string }[];
  /** A null value is kept private by its owner. */
  stats?: { value: number | null; label: string; onPress?: () => void }[];
  /** The buttons under it. */
  children?: React.ReactNode;
};

/**
 * Who a profile belongs to, under its cover photo. Every profile uses it: your
 * own, another traveler's and a tour guide's. What sets them apart is the badge
 * next to the name.
 */
export default function ProfileIdentity({
  userId,
  avatarUrl,
  name,
  username,
  isGuide = false,
  level = null,
  expertCity,
  interests = [],
  bio,
  meta = [],
  stats = [],
  children,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.block}>
      <LinearGradient
        colors={['#f0a35c', '#e0527d', '#6a5cf0', '#2a9bb0']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.avatarRing}
      >
        <PersonAvatar avatarUrl={avatarUrl} name={name} size={80} style={styles.avatarInner} />
      </LinearGradient>

      <View style={styles.nameRow}>
        <Text style={styles.name}>{name}</Text>
        <TeamBadge userId={userId} />
        <RoleBadge isGuide={isGuide} level={level} />
      </View>
      {username ? <CopyProfileLink username={username} style={styles.usernameRow} /> : null}

      {bio ? <Text style={styles.bio}>{bio}</Text> : null}

      {expertCity || interests.length > 0 ? (
        <View style={styles.chipsRow}>
          {expertCity ? (
            <View style={[styles.chip, styles.chipGold]}>
              <Ionicons name="ribbon-outline" size={iconSize.xs} color={colors.accentDark} />
              <Text style={styles.chipGoldText}>خبير محلي · {expertCity}</Text>
            </View>
          ) : null}
          {interests.map((tag) => (
            <View key={tag} style={styles.chip}>
              <Text style={styles.chipText}>{tag}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {meta.length > 0 ? (
        <View style={styles.metaRow}>
          {meta.map((m) => (
            <View key={m.icon} style={styles.metaItem}>
              <Ionicons name={m.icon} size={iconSize.xs} color={colors.textMuted} />
              <Text style={styles.metaText}>{m.text}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {stats.length > 0 ? (
        <View style={styles.statsCard}>
          {stats.map((s, i) => (
            <React.Fragment key={s.label}>
              {i > 0 ? <View style={styles.statDivider} /> : null}
              <TouchableOpacity
                style={styles.statCell}
                activeOpacity={0.7}
                disabled={!s.onPress}
                accessibilityRole={s.onPress ? 'button' : 'text'}
                accessibilityLabel={`${s.label}: ${s.value ?? 'خاص'}`}
                onPress={s.onPress}
              >
                {s.value === null ? (
                  <View style={styles.statLock} accessible accessibilityLabel="خاص">
                    <Ionicons name="lock-closed" size={iconSize.md} color={colors.textMuted} />
                  </View>
                ) : (
                  <Text style={styles.statValue}>{s.value}</Text>
                )}
                <Text style={styles.statLabel}>{s.label}</Text>
              </TouchableOpacity>
            </React.Fragment>
          ))}
        </View>
      ) : null}

      {children}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  block: { paddingHorizontal: spacing.lg, marginTop: -46 },
  avatarRing: {
    alignSelf: 'flex-end',
    width: 86,
    height: 86,
    borderRadius: 43,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 3,
  },
  avatarInner: { borderWidth: 3, borderColor: colors.background },
  nameRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  // A long name takes a line of its own before it breaks between letters.
  name: { maxWidth: '100%', color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'right' },
  usernameRow: { alignSelf: 'flex-end', marginTop: 2 },
  chipsRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.sm },
  chip: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.tag,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  chipText: { color: colors.primaryInk, fontSize: fontSize.small, fontWeight: '600' },
  chipGold: { backgroundColor: colors.accentSoft },
  chipGoldText: { color: colors.accentDark, fontSize: fontSize.small, fontWeight: '700' },
  bio: { color: colors.text, fontSize: fontSize.body, textAlign: 'right', lineHeight: 20, marginTop: spacing.sm },
  metaRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.sm },
  metaItem: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  metaText: { color: colors.textMuted, fontSize: fontSize.base },
  statsCard: {
    flexDirection: 'row-reverse',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    marginTop: spacing.lg,
    paddingVertical: spacing.sm,
  },
  statCell: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 2 },
  statDivider: { width: 1, backgroundColor: colors.border, marginVertical: spacing.xs },
  statLock: { minHeight: 26, justifyContent: 'center' },
  statValue: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  statLabel: { color: colors.textMuted, fontSize: fontSize.small },
});
