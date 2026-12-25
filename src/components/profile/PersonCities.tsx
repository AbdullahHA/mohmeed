import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import PlaceImage from '../PlaceImage';
import RtlScrollRow from '../RtlScrollRow';
import { fontSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import type { Stamp } from '../../lib/travelStats';
import type { RootStackParamList } from '../../navigation/types';

type Props = {
  stamps: Stamp[];
  /** Cities I've been to as well. */
  shared: ReadonlySet<string>;
  /** Opens the passport, for a place without a page of its own. */
  onPassport: () => void;
};

/** The places someone has been to, the newest first. */
export default function PersonCities({ stamps, shared, onPassport }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <RtlScrollRow contentContainerStyle={styles.row}>
      {stamps.map((stamp) => {
        const { id, name, image, flag, destinationId } = stamp;
        const detail = destinationId && shared.has(destinationId) ? 'زرتوها كلكم' : stamp.detail;
        return (
          <TouchableOpacity
            key={id}
            style={styles.item}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={`${name}، ${detail}`}
            onPress={() => (destinationId ? navigation.navigate('DestinationDetail', { destinationId }) : onPassport())}
          >
            {image ? (
              <PlaceImage source={image} destinationId={destinationId} style={styles.photo} />
            ) : (
              <View style={[styles.photo, styles.flag]}>
                <Text style={styles.flagText}>{flag ?? '📍'}</Text>
              </View>
            )}
            <Text style={styles.name} numberOfLines={1}>{name}</Text>
            <Text style={styles.detail} numberOfLines={1}>{detail}</Text>
          </TouchableOpacity>
        );
      })}
    </RtlScrollRow>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  row: { flexDirection: 'row-reverse', paddingHorizontal: spacing.lg, gap: spacing.sm },
  item: { width: 100, gap: 2 },
  photo: { width: 100, height: 80, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  flag: { alignItems: 'center', justifyContent: 'center' },
  flagText: { fontSize: fontSize.hero },
  name: { color: colors.text, fontSize: fontSize.small, fontWeight: '700', textAlign: 'center', marginTop: spacing.xs },
  detail: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'center' },
});
