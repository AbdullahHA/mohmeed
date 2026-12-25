import React, { useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from '../Text';
import { iconSize, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import type { Stamp } from '../../lib/travelStats';

/** A stamp's round picture: the city's photo, or the country's flag. */
export default function StampCircle({ stamp, size }: { stamp: Stamp; size: number }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const round = { width: size, height: size, borderRadius: size / 2 };
  const inner = size - 8;
  return (
    <View style={[styles.ring, round, { borderColor: stamp.color }]}>
      {stamp.image ? (
        <Image source={stamp.image} style={{ width: inner, height: inner, borderRadius: inner / 2 }} />
      ) : stamp.flag ? (
        <Text style={{ fontSize: size * 0.42, lineHeight: size * 0.62 }} allowFontScaling={false}>{stamp.flag}</Text>
      ) : (
        <Ionicons name="location" size={iconSize.lg} color={stamp.color} />
      )}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  ring: { borderWidth: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
});
