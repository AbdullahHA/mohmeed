import React, { useMemo } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  TouchableOpacity,
  } from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useShareStatus } from '../lib/liveShareWatch';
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

  const { status, position, failed, retry } = useShareStatus(channel, expiresAtMs);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>موقع {friend?.name ?? ''}</Text>
        <HeaderSpacer />
      </View>

      <View style={styles.body}>
        {status === 'ended' ? (
          <>
            <Ionicons name="time-outline" size={40} color={colors.textFaint} />
            <Text style={styles.title}>انتهت المشاركة</Text>
          </>
        ) : failed && !position ? (
          <>
            <Ionicons name="alert-circle-outline" size={40} color={colors.red} />
            <Text style={styles.title}>ما قدرنا نوصل لموقع {friend?.name ?? 'صديقك'}</Text>
            <TouchableOpacity
              style={styles.openMapsButton}
              activeOpacity={0.85}
              onPress={retry}
            >
              <Text style={styles.openMapsText}>إعادة المحاولة</Text>
            </TouchableOpacity>
          </>
        ) : !position ? (
          <>
            <Ionicons name="location-outline" size={40} color={colors.primaryInk} />
            <Text style={styles.title}>
              {status === 'quiet' ? `ما يوصل موقع ${friend?.name ?? 'صديقك'} الحين` : `بانتظار موقع ${friend?.name ?? 'صديقك'}...`}
            </Text>
            <Text style={styles.subtitle}>المشاركة تشتغل والتطبيق مفتوح في الجوال الثاني بس، ويطلع لك الموقع هنا أول ما يوصل</Text>
          </>
        ) : (
          <>
            <Ionicons name="location" size={40} color={status === 'live' ? colors.success : colors.textFaint} />
            <Text style={styles.title}>{status === 'live' ? `${friend?.name ?? 'صديقك'} هنا الحين` : `آخر موقع وصل من ${friend?.name ?? 'صديقك'}`}</Text>
            <Text style={styles.subtitle}>
              آخر تحديث: {new Date(position.at).toLocaleTimeString('ar-SA-u-ca-gregory-nu-latn', { hour: 'numeric', minute: '2-digit' })}
            </Text>
            <TouchableOpacity
              style={styles.openMapsButton}
              activeOpacity={0.85}
              onPress={() => openLink(getMapsUrl(position))}
            >
              <Ionicons name="navigate-outline" size={iconSize.sm} color={colors.textOnPrimary} />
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
    paddingVertical: spacing.sm,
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
    borderRadius: radius.button,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    marginTop: spacing.lg,
  },
  openMapsText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
});
