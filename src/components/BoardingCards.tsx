import React from 'react';
import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import { fixedColors, fontSize, radius, spacing } from '../theme/colors';

type Card = { city: string; code: string; color: string; image: ImageSourcePropType };

const ALULA: Card = { city: 'العلا', code: 'ULH', color: fixedColors.category.landmarks, image: require('../assets/images/alula.png') };
const JEDDAH: Card = { city: 'جدة', code: 'JED', color: '#0151e3', image: require('../assets/images/jeddah.png') };
const RED_SEA: Card = { city: 'البحر الأحمر', code: 'RSI', color: '#1c7f92', image: require('../assets/images/redsea.png') };
const ABHA: Card = { city: 'أبها', code: 'AHB', color: '#17774c', image: require('../assets/images/abha.png') };
const MARBELLA: Card = { city: 'ماربيا', code: 'AGP', color: '#8b5d37', image: require('../assets/images/marbella.png') };

const ROWS: Card[][] = [
  [JEDDAH, ALULA, MARBELLA],
  [ABHA, RED_SEA, JEDDAH],
  [ALULA, MARBELLA, ABHA],
  [RED_SEA, JEDDAH, ALULA],
];

/**
 * Tilted boarding passes behind the top of the sign-in page. Only a picture:
 * screen readers skip it, and it ignores the phone's text size.
 */
export default function BoardingCards({ height, fadeTo }: { height: number; fadeTo: string }) {
  return (
    <View
      style={[styles.box, { height }]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.tilt}>
        {ROWS.map((row, i) => (
          <View key={i} style={[styles.row, { marginLeft: i % 2 ? -70 : 0 }]}>
            {row.map((card) => (
              <Pass key={card.code} {...card} />
            ))}
          </View>
        ))}
      </View>
      <LinearGradient colors={[`${fadeTo}66`, `${fadeTo}00`, fadeTo]} locations={[0, 0.35, 1]} style={StyleSheet.absoluteFill} />
    </View>
  );
}

function Pass({ city, code, color, image }: Card) {
  return (
    <View style={[styles.pass, { backgroundColor: color }]}>
      <Image source={image} style={styles.photo} />
      <View style={styles.words}>
        <View style={styles.route}>
          <Text style={styles.code} maxFontSizeMultiplier={1}>RUH</Text>
          <Ionicons name="airplane" size={12} color="#fff" />
          <Text style={styles.code} maxFontSizeMultiplier={1}>{code}</Text>
        </View>
        <Text style={styles.city} maxFontSizeMultiplier={1} numberOfLines={1}>{city}</Text>
      </View>
      <View style={styles.stub}>
        <Text style={styles.stubCode} maxFontSizeMultiplier={1}>{code}</Text>
      </View>
    </View>
  );
}

const WIDTH = 250;

const styles = StyleSheet.create({
  box: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  // Wider than any phone, so the tilted corners never show an empty patch.
  tilt: {
    position: 'absolute',
    top: -40,
    left: '50%',
    width: WIDTH * 3 + spacing.md * 2,
    marginLeft: -(WIDTH * 3 + spacing.md * 2) / 2,
    gap: spacing.md,
    transform: [{ rotate: '-18deg' }],
  },
  row: { flexDirection: 'row', gap: spacing.md },
  pass: { width: WIDTH, height: 92, borderRadius: radius.card, overflow: 'hidden', flexDirection: 'row-reverse' },
  photo: { width: 82, height: 92 },
  words: { flex: 1, justifyContent: 'center', alignItems: 'flex-end', paddingHorizontal: spacing.md, gap: 2 },
  route: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  code: { color: '#fff', fontSize: fontSize.small, fontWeight: '600' },
  city: { color: '#fff', fontSize: fontSize.title, fontWeight: '700', textAlign: 'right' },
  stub: { width: 40, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1.5, borderRightColor: 'rgba(255,255,255,0.5)', borderStyle: 'dashed' },
  stubCode: { width: 60, textAlign: 'center', color: '#fff', fontSize: fontSize.subtitle, fontWeight: '700', transform: [{ rotate: '-90deg' }] },
});
