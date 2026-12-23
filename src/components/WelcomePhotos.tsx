import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Image, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import DesertHero from './DesertHero';
import { supabase } from '../lib/supabase';

// A full-screen photo needs about this many pixels to look sharp on a phone.
const MIN_HEIGHT = 900;
const MIN_WIDTH = 700;
const MAX_PHOTOS = 3;
const SECONDS_EACH = 5;

const sizeOf = (uri: string) =>
  new Promise<{ uri: string; big: boolean }>((resolve) =>
    Image.getSize(
      uri,
      (width, height) => resolve({ uri, big: width >= MIN_WIDTH && height >= MIN_HEIGHT }),
      () => resolve({ uri, big: false }),
    ),
  );

/** City photos the team uploaded in the dashboard and that are big enough. Links to other sites are left out: they expire. */
async function loadPhotos(): Promise<string[]> {
  const { data } = await supabase.from('destinations').select('image_url').order('sort_order', { ascending: true }).limit(12);
  const urls = (data ?? [])
    .map((row) => row.image_url)
    .filter((url): url is string => typeof url === 'string' && url.includes('/storage/v1/object/public/'));
  const found: string[] = [];
  // One at a time, so a slow connection doesn't download a dozen photos for three.
  for (const url of urls) {
    if ((await sizeOf(url)).big) found.push(url);
    if (found.length === MAX_PHOTOS) break;
  }
  return found;
}

/**
 * Behind the first screen anyone sees. The drawn desert shows right away, then
 * the cities' photos take turns over it. It stays the desert offline, or while
 * no city has a photo big enough.
 */
export default function WelcomePhotos({ onChange }: { onChange: (index: number, count: number) => void }) {
  const [photos, setPhotos] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [still, setStill] = useState(false);

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => {
        if (!cancelled) setStill(on);
      })
      .catch(() => {});
    loadPhotos()
      .then((found) => {
        if (!cancelled) setPhotos(found);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (still || photos.length < 2) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % photos.length), SECONDS_EACH * 1000);
    return () => clearInterval(timer);
  }, [still, photos.length]);

  const count = still ? Math.min(photos.length, 1) : photos.length;
  useEffect(() => onChange(index, count), [index, count, onChange]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <DesertHero style={styles.fill} />
      {photos.map((uri, i) => (
        <Photo key={uri} uri={uri} shown={i === index} still={still} />
      ))}
      <LinearGradient
        colors={['rgba(10,14,30,0.35)', 'rgba(10,14,30,0.05)', 'rgba(12,18,51,0.72)', '#0c1233']}
        locations={[0, 0.25, 0.68, 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

function Photo({ uri, shown, still }: { uri: string; shown: boolean; still: boolean }) {
  const [loaded, setLoaded] = useState(false);
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(opacity, { toValue: shown && loaded ? 1 : 0, duration: still ? 0 : 900, useNativeDriver: true }).start();
  }, [shown, loaded, still, opacity]);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity }]}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" onLoad={() => setLoaded(true)} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
