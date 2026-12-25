import React, { useMemo } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ImageBackground,
} from 'react-native';
import Text from './Text';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import type { Destination } from '../data/destinations';

type Props = {
  destination: Destination;
  onPress?: () => void;
  /** Overrides the fixed width, for rows too short to scroll. */
  width?: number;
};

export default function DestinationCard({ destination, onPress, width }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <TouchableOpacity style={[styles.card, width != null && { width }]} activeOpacity={0.85} onPress={onPress}>
      <ImageBackground
        source={destination.image}
        style={styles.image}
        imageStyle={styles.imageRadius}
      >
        <View style={styles.overlay} />
        {destination.trending ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>الأكثر طلبًا</Text>
          </View>
        ) : null}
        <View style={styles.textWrap}>
          <Text style={styles.name}>{destination.name}</Text>
          <Text style={styles.tagline} numberOfLines={1}>
            {destination.tagline}
          </Text>
        </View>
      </ImageBackground>
    </TouchableOpacity>
  );
}

const CARD_WIDTH = 150;

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    width: CARD_WIDTH,
    minHeight: 190,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  image: {
    flexGrow: 1,
    justifyContent: 'flex-end',
  },
  imageRadius: {
    width: '100%',
    height: '100%',
    borderRadius: radius.md,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.overlay,
  },
  badge: {
    position: 'absolute',
    top: 0,
    right: 0,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.tag,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    margin: spacing.sm,
  },
  badgeText: {
    color: colors.accentDark,
    fontSize: fontSize.tiny,
    fontWeight: '700',
  },
  textWrap: {
    padding: spacing.sm,
    // Clear of the "most searched" badge when the text is large.
    paddingTop: spacing.xxl,
  },
  name: {
    color: colors.textOnPrimary,
    fontSize: fontSize.subtitle,
    fontWeight: '700',
    textAlign: 'right',
  },
  tagline: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: fontSize.small,
    textAlign: 'right',
    marginTop: 2,
  },
});
