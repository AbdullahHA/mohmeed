import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  TouchableOpacity,
  } from 'react-native';
import Text from '../components/Text';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { supabase } from '../lib/supabase';
import { getMapsUrl } from '../utils/place';
import type { RootStackParamList } from '../navigation/types';
import { openLink } from '../lib/openLink';

type Route = RouteProp<RootStackParamList, 'LocationView'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function LocationViewScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { friends } = useAppState();
  const { channel, friendId, expiresAtMs } = route.params;
  const friend = friends.find((f) => f.id === friendId);

  const [position, setPosition] = useState<{ latitude: number; longitude: number; at: number } | null>(null);
  const [expired, setExpired] = useState(Date.now() >= expiresAtMs);
  const [connectionError, setConnectionError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    setConnectionError(false);
    const ch = supabase
      .channel(channel)
      .on('broadcast', { event: 'position' }, (payload) => {
        setPosition(payload.payload as any);
      })
      .subscribe((status) => {
        if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setConnectionError(true);
        }
      });
    return () => {
      supabase.removeChannel(ch);
    };
  }, [channel, retryTick]);

  useEffect(() => {
    const timer = setInterval(() => setExpired(Date.now() >= expiresAtMs), 5000);
    return () => clearInterval(timer);
  }, [expiresAtMs]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} activeOpacity={0.8} accessibilityLabel="إغلاق" hitSlop={12}>
          <Ionicons name="close" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>موقع {friend?.name ?? ''}</Text>
        <View style={{ width: 22 }} />
      </View>

      <View style={styles.body}>
        {expired ? (
          <>
            <Ionicons name="time-outline" size={40} color={colors.textFaint} />
            <Text style={styles.title}>انتهت مدة المشاركة</Text>
          </>
        ) : connectionError ? (
          <>
            <Ionicons name="alert-circle-outline" size={40} color={colors.red} />
            <Text style={styles.title}>تعذّر الاتصال بموقع {friend?.name ?? 'صديقك'}</Text>
            <TouchableOpacity
              style={styles.openMapsButton}
              activeOpacity={0.85}
              onPress={() => setRetryTick((t) => t + 1)}
            >
              <Text style={styles.openMapsText}>إعادة المحاولة</Text>
            </TouchableOpacity>
          </>
        ) : !position ? (
          <>
            <Ionicons name="location-outline" size={40} color={colors.primary} />
            <Text style={styles.title}>بانتظار موقع {friend?.name ?? 'صديقك'}...</Text>
          </>
        ) : (
          <>
            <Ionicons name="location" size={40} color={colors.success} />
            <Text style={styles.title}>{friend?.name} هنا الحين</Text>
            <Text style={styles.subtitle}>
              آخر تحديث: {new Date(position.at).toLocaleTimeString('ar-SA-u-ca-gregory-nu-latn', { hour: 'numeric', minute: '2-digit' })}
            </Text>
            <TouchableOpacity
              style={styles.openMapsButton}
              activeOpacity={0.85}
              onPress={() => openLink(getMapsUrl(position))}
            >
              <Ionicons name="navigate-outline" size={16} color={colors.textOnPrimary} />
              <Text style={styles.openMapsText}>افتح في الخرائط</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.sm },
  title: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'center' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center' },
  openMapsButton: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    marginTop: spacing.lg,
  },
  openMapsText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
});
