import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View, type ImageSourcePropType } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from '../Text';
import PlaceImage from '../PlaceImage';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';

type Props = {
  title: string;
  subtitle?: string;
  /** What a tap does, when the title doesn't say it. */
  action?: string;
  onPress: () => void;
  /** Red, for something that can't wait. */
  urgent?: boolean;
  /** Puts it away. */
  onClose?: () => void;
} & (
  | { icon: keyof typeof Ionicons.glyphMap; photo?: undefined; destinationId?: undefined }
  | { icon?: undefined; photo: ImageSourcePropType; destinationId: string }
);

/** A card on Home that opens something: an icon or a city's photo, and up to two lines. */
export default function HomeRow({ icon, photo, destinationId, title, subtitle, action, onPress, urgent, onClose }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.card}>
      <TouchableOpacity
        style={[styles.main, photo !== undefined && styles.mainWithPhoto]}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={[title, subtitle, action].filter(Boolean).join('، ')}
        onPress={onPress}
      >
        {photo !== undefined ? (
          <View style={styles.photo}>
            <PlaceImage source={photo} destinationId={destinationId} style={styles.photoFill} />
          </View>
        ) : (
          <View style={[styles.icon, urgent && { backgroundColor: colors.redSoft }]}>
            <Ionicons name={icon} size={iconSize.md} color={urgent ? colors.redDark : colors.primaryInk} />
          </View>
        )}
        <View style={styles.words}>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          {action ? <Text style={styles.action}>{action}</Text> : null}
        </View>
        {onClose ? null : <Ionicons name="chevron-back" size={iconSize.sm} color={colors.textFaint} />}
      </TouchableOpacity>
      {onClose ? (
        <TouchableOpacity
          style={styles.close}
          activeOpacity={0.6}
          accessibilityRole="button"
          accessibilityLabel={`إغلاق ${title}`}
          onPress={onClose}
        >
          <Ionicons name="close" size={iconSize.md} color={colors.textMuted} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  main: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md, minHeight: 64, padding: spacing.md },
  // The photo runs to the card's edge.
  mainWithPhoto: { paddingVertical: 0, paddingRight: 0, minHeight: 80 },
  photo: { width: 88, alignSelf: 'stretch' },
  photoFill: { position: 'absolute', width: '100%', height: '100%' },
  icon: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1, gap: 2, paddingVertical: spacing.xs },
  title: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
  action: { color: colors.primaryInk, fontSize: fontSize.small, fontWeight: '700', textAlign: 'right' },
  close: { width: 44, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
});
