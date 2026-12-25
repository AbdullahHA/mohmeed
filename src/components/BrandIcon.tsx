import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../context/ThemeContext';

export type Brand = 'instagram' | 'x' | 'tiktok' | 'snapchat' | 'youtube' | 'linkedin' | 'facebook';

/** A social network's logo in its own colors, readable on light and dark. */
export default function BrandIcon({ brand, size = 32 }: { brand: Brand; size?: number }) {
  const { colors } = useTheme();
  const box = [styles.box, { width: size, height: size }];

  switch (brand) {
    case 'instagram':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Defs>
            <LinearGradient id="instagram" x1="0" y1="1" x2="1" y2="0">
              <Stop offset="0" stopColor="#FEC053" />
              <Stop offset="0.35" stopColor="#F2203E" />
              <Stop offset="0.7" stopColor="#B729A8" />
              <Stop offset="1" stopColor="#7C3AED" />
            </LinearGradient>
          </Defs>
          <Rect x="1.5" y="1.5" width="29" height="29" rx="8.5" fill="none" stroke="url(#instagram)" strokeWidth="3" />
          <Circle cx="16" cy="16" r="6.7" fill="none" stroke="#E0305F" strokeWidth="3" />
          <Circle cx="24.4" cy="7.6" r="1.9" fill="#A030B8" />
        </Svg>
      );
    case 'x':
      return <Ionicons name="logo-x" size={size} color={colors.text} />;
    case 'tiktok':
      return (
        <View style={box}>
          <Ionicons name="logo-tiktok" size={size} color="#25F4EE" style={[styles.layer, { left: -1.5, top: -1 }]} />
          <Ionicons name="logo-tiktok" size={size} color="#FE2C55" style={[styles.layer, { left: 1.5, top: 1 }]} />
          <Ionicons name="logo-tiktok" size={size} color={colors.text} style={styles.layer} />
        </View>
      );
    case 'snapchat':
      return (
        <View style={[box, { backgroundColor: '#FFFC00', borderRadius: size * 0.24 }]}>
          <Ionicons name="logo-snapchat" size={size * 0.72} color="#000" />
        </View>
      );
    case 'youtube':
      return (
        <View style={box}>
          <View style={[styles.behind, { width: size * 0.4, height: size * 0.36 }]} />
          <Ionicons name="logo-youtube" size={size} color="#FF0000" style={styles.layer} />
        </View>
      );
    // The letter is a hole in the glyph, so white has to sit behind it.
    case 'linkedin':
      return (
        <View style={box}>
          <View style={[styles.behind, { width: size * 0.8, height: size * 0.8 }]} />
          <Ionicons name="logo-linkedin" size={size} color="#0A66C2" style={styles.layer} />
        </View>
      );
    case 'facebook':
      return (
        <View style={box}>
          <View style={[styles.behind, { width: size * 0.8, height: size * 0.8, borderRadius: size }]} />
          <Ionicons name="logo-facebook" size={size} color="#0866FF" style={styles.layer} />
        </View>
      );
  }
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  layer: { position: 'absolute', left: 0, top: 0 },
  behind: { backgroundColor: '#fff' },
});
