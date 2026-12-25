import React, { forwardRef, type ComponentRef } from 'react';
import { Image, StyleSheet, View, type TextProps } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import AppText from '../Text';
import { CARD_HEIGHT, CARD_WIDTH } from '../TripCard';
import { flagForRegion } from '../../data/countryFlags';
import { COUNTRIES, countOf } from '../../lib/arabicCount';
import type { TravelStats } from '../../lib/travelStats';
import { radius, spacing } from '../../theme/colors';

const SHOWN = 15;

// The phone's text size setting would push the text out of a fixed picture.
function Text(props: TextProps) {
  return <AppText allowFontScaling={false} {...props} />;
}

/** «سفراتي»: the countries someone has been to, as one picture. No name and no
 * dates on it: people post it where strangers can see it. */
const TravelsCard = forwardRef<ComponentRef<typeof View>, { stats: TravelStats }>(function TravelsCard({ stats }, ref) {
  const names = [...stats.countries];
  const more = names.length - SHOWN;
  const shown = more > 0 ? names.slice(0, SHOWN - 1) : names;
  return (
    <View ref={ref} collapsable={false} style={styles.card}>
      <LinearGradient colors={['#0c1233', '#1b2a78', '#0151e3']} locations={[0, 0.6, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.content}>
        <View>
          <Text style={styles.eyebrow}>سفراتي</Text>
          <Text style={styles.count}>{countOf(stats.countriesCount, COUNTRIES)}</Text>
          <Text style={styles.world}>
            {stats.worldPercent > 0 ? `${stats.worldPercent}% من العالم` : 'أول الطريق حول العالم'}
          </Text>
        </View>
        <View style={styles.flags}>
          {shown.map((name) => (
            <View key={name} style={styles.country}>
              <Text style={styles.flag}>{flagForRegion(name) ?? '🌍'}</Text>
              <Text style={styles.name} numberOfLines={1}>{name}</Text>
            </View>
          ))}
          {more > 0 ? (
            <View style={styles.country}>
              <Text style={styles.name}>و{countOf(names.length - shown.length, COUNTRIES)} غيرها</Text>
            </View>
          ) : null}
        </View>
        <View style={styles.brand}>
          <Image source={require('../../../assets/logo.png')} style={styles.logo} resizeMode="contain" />
          <Text style={styles.brandName}>يلا نسافر</Text>
          <Text style={styles.brandStore}>على App Store</Text>
        </View>
      </View>
    </View>
  );
});

export default TravelsCard;

const styles = StyleSheet.create({
  card: { width: CARD_WIDTH, height: CARD_HEIGHT, overflow: 'hidden' },
  // Instagram and Snapchat draw their own buttons over the top and the bottom.
  content: { flex: 1, justifyContent: 'space-between', paddingHorizontal: spacing.xl, paddingTop: 72, paddingBottom: 72 },
  eyebrow: { color: 'rgba(255,255,255,0.85)', fontSize: 18, lineHeight: 30, fontWeight: '600', textAlign: 'right' },
  count: { color: '#fff', fontSize: 52, lineHeight: 74, fontWeight: '700', textAlign: 'right' },
  world: { color: '#f3c27a', fontSize: 18, lineHeight: 30, fontWeight: '700', textAlign: 'right' },
  flags: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  country: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    maxWidth: '100%',
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  flag: { fontSize: 18, lineHeight: 26 },
  name: { flexShrink: 1, color: '#fff', fontSize: 14, lineHeight: 22, fontWeight: '600' },
  brand: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  logo: { width: 18, height: 26, tintColor: '#fff' },
  brandName: { color: '#fff', fontSize: 16, lineHeight: 26, fontWeight: '700' },
  brandStore: { color: 'rgba(255,255,255,0.75)', fontSize: 12, lineHeight: 20 },
});
