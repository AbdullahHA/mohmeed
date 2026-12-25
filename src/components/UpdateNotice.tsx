import React, { useEffect, useMemo, useState } from 'react';
import { Image, Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import Text from './Text';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { openLink } from '../lib/openLink';
import { supabase } from '../lib/supabase';

const STORE_URL = 'https://apps.apple.com/sa/app/id6828879673';
const LATER_KEY = 'yalla-nsafer:update-notice-later';
const QUIET_MS = 3 * 24 * 3600 * 1000;

export function isOlderVersion(current: string, wanted: string): boolean {
  const a = current.split('.').map(Number);
  const b = wanted.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  }
  return false;
}

/** «حدّث التطبيق», switched on from the dashboard for versions older than the one set there. */
export default function UpdateNotice() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [notice, setNotice] = useState<{ minVersion: string; message: string } | null>(null);

  useEffect(() => {
    const current = Constants.expoConfig?.version;
    if (Platform.OS !== 'ios' || !current) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase.from('app_update_notice').select('enabled,min_version,message').maybeSingle();
      if (!data?.enabled || !isOlderVersion(current, data.min_version)) return;
      const saved = await AsyncStorage.getItem(LATER_KEY).catch(() => null);
      const [version, at] = (saved ?? '').split('|');
      if (version === data.min_version && Date.now() - Number(at) < QUIET_MS) return;
      if (!cancelled) setNotice({ minVersion: data.min_version, message: data.message });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!notice) return null;

  const later = () => {
    AsyncStorage.setItem(LATER_KEY, `${notice.minVersion}|${Date.now()}`).catch(() => {});
    setNotice(null);
  };

  return (
    <View style={styles.backdrop} accessibilityViewIsModal>
      <View style={styles.card}>
        <View style={styles.logoTile}>
          <Image source={require('../../assets/logo.png')} style={styles.logo} resizeMode="contain" />
        </View>
        <Text style={styles.title}>فيه نسخة جديدة</Text>
        <Text style={styles.message}>{notice.message}</Text>
        <TouchableOpacity
          style={styles.button}
          activeOpacity={0.85}
          accessibilityRole="button"
          onPress={() => {
            later();
            void openLink(STORE_URL);
          }}
        >
          <Text style={styles.buttonText}>حدّث الحين</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.later} activeOpacity={0.7} accessibilityRole="button" onPress={later}>
          <Text style={styles.laterText}>بعدين</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.xl,
  },
  logoTile: { width: 72, height: 72, borderRadius: radius.card, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  logo: { width: 48, height: 48 },
  title: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'center', marginTop: spacing.md },
  message: { color: colors.textMuted, fontSize: fontSize.body, lineHeight: 22, textAlign: 'center', marginTop: spacing.xs },
  button: {
    alignSelf: 'stretch',
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    marginTop: spacing.lg,
  },
  buttonText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
  later: { minHeight: 44, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', marginTop: spacing.xs },
  laterText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
});
