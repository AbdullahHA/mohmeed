import React, { forwardRef, type ComponentRef } from 'react';
import { View, Image, StyleSheet, type ImageSourcePropType, type TextProps } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import PlaceImage from './PlaceImage';
import AppText from './Text';
import { radius, spacing } from '../theme/colors';
import { ACTIVITIES, DAYS, wordFor } from '../lib/arabicCount';
import type { TripStats } from '../lib/tripStats';

/** Story size: 360×640 points is 1080×1920 pixels on a 3x phone. The card is
 * always laid out at this size, so the picture is the same on every phone. */
export const CARD_WIDTH = 360;
export const CARD_HEIGHT = 640;

type Props = {
  destination: string;
  /** Null when the trip has no dates. */
  dates: string | null;
  stats: TripStats;
  photo: ImageSourcePropType;
  destinationId?: string | null;
  onPhotoLoad: () => void;
};

// The phone's text size setting would push the text out of a fixed picture.
function Text(props: TextProps) {
  return <AppText allowFontScaling={false} {...props} />;
}

/** The picture a traveller shares after a trip. It carries no names, budget or
 * trip title: people post it where strangers can see it. */
const TripCard = forwardRef<ComponentRef<typeof View>, Props>(function TripCard(
  { destination, dates, stats, photo, destinationId, onPhotoLoad },
  ref
) {
  const figures = [
    { value: stats.dayCount, label: wordFor(stats.dayCount, DAYS) },
    { value: stats.activityCount, label: wordFor(stats.activityCount, ACTIVITIES) },
    { value: Math.round(stats.km), label: 'كم' },
  ].filter((f) => f.value > 0);

  return (
    <View ref={ref} collapsable={false} style={styles.card}>
      <PlaceImage source={photo} destinationId={destinationId} onLoad={onPhotoLoad} style={styles.photo} />
      <LinearGradient
        colors={['rgba(10,14,30,0)', 'rgba(10,14,30,0.55)', 'rgba(10,14,30,0.92)']}
        locations={[0.35, 0.62, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.content}>
        <Text style={styles.eyebrow}>{dates ? `رحلتي · ${dates}` : 'رحلتي'}</Text>
        <Text style={[styles.destination, destination.length > 12 && styles.destinationLong]} numberOfLines={2}>
          {destination}
        </Text>
        {figures.length > 0 ? (
          <View style={styles.figures}>
            {figures.map((f) => (
              <View key={f.label} style={styles.figure}>
                <Text style={styles.figureValue}>{f.value.toLocaleString('en-US')}</Text>
                <Text style={styles.figureLabel}>{f.label}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {stats.placeNames.length > 0 ? (
          <Text style={styles.places} numberOfLines={2}>{stats.placeNames.slice(0, 3).join(' · ')}</Text>
        ) : null}
        <View style={styles.brand}>
          <Image source={require('../../assets/logo.png')} style={styles.logo} resizeMode="contain" />
          <Text style={styles.brandName}>يلا نسافر</Text>
          <Text style={styles.brandStore}>على App Store</Text>
        </View>
      </View>
    </View>
  );
});

export default TripCard;

const styles = StyleSheet.create({
  card: { width: CARD_WIDTH, height: CARD_HEIGHT, backgroundColor: '#141a2b', overflow: 'hidden' },
  photo: { position: 'absolute', width: CARD_WIDTH, height: CARD_HEIGHT, resizeMode: 'cover' },
  // Instagram and Snapchat draw their own buttons over the bottom of a story.
  content: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: spacing.xl, paddingBottom: 72 },
  eyebrow: { color: 'rgba(255,255,255,0.85)', fontSize: 15, lineHeight: 24, fontWeight: '600', textAlign: 'right' },
  destination: { color: '#fff', fontSize: 46, lineHeight: 64, fontWeight: '700', textAlign: 'right' },
  destinationLong: { fontSize: 32, lineHeight: 46 },
  figures: { flexDirection: 'row-reverse', gap: spacing.sm, marginTop: spacing.sm },
  figure: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  figureValue: { color: '#fff', fontSize: 24, lineHeight: 34, fontWeight: '700' },
  figureLabel: { color: 'rgba(255,255,255,0.85)', fontSize: 13, lineHeight: 20 },
  places: { color: 'rgba(255,255,255,0.9)', fontSize: 14, lineHeight: 22, textAlign: 'right', marginTop: spacing.md },
  brand: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm, marginTop: spacing.lg },
  logo: { width: 18, height: 26, tintColor: '#fff' },
  brandName: { color: '#fff', fontSize: 16, lineHeight: 26, fontWeight: '700' },
  brandStore: { color: 'rgba(255,255,255,0.75)', fontSize: 12, lineHeight: 20 },
});
