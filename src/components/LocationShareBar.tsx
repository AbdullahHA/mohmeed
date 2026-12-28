import React, { useEffect, useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PageColumn from './PageColumn';
import Text from './Text';
import { fontSize, iconSize, maxWidth, radius, spacing, type ThemeColors } from '../theme/colors';
import { useLoadedAppState } from '../context/AppState';
import { useTheme } from '../context/ThemeContext';
import { useAppLocked } from '../lib/appLock';
import { setSharingCovered, stopSharing, useLiveLocation } from '../lib/liveLocation';
import type { RootStackParamList } from '../navigation/types';

/**
 * Around every page of the app, with the column it sits in, so the stop button
 * is on whichever one is open while a live location is being sent. It takes its
 * own space at the bottom: at the top it would throw off the pages that move up
 * for the keyboard.
 */
export function WithLocationShareBar({ page, children }: { page: string; children: React.ReactNode }) {
  const { share } = useLiveLocation();
  return (
    <View style={fill.flex}>
      <PageColumn page={page}>{children}</PageColumn>
      {/* The sharing page has the same button. */}
      {share && page !== 'LocationShare' ? <Bar friendId={share.friendId} /> : null}
    </View>
  );
}

function Bar({ friendId }: { friendId: string }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, spacing.xs), paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={styles.row}>
        <TouchableOpacity
          style={styles.open}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityHint="يفتح صفحة المشاركة"
          onPress={() => navigation.navigate('LocationShare', { friendId })}
        >
          <Ionicons name="location" size={iconSize.sm} color={colors.successDark} />
          <Text style={styles.text}>تشارك موقعك</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.stop}
          activeOpacity={0.7}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="إيقاف مشاركة الموقع"
          onPress={stopSharing}
        >
          <Text style={styles.stopText}>إيقاف</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

/** Ends the share with the things that can't go on without it being seen: the
 * pages going away (signing out, a crash) or the friend not being one anymore. */
export function LocationShareGuard() {
  const { share, startingWith } = useLiveLocation();
  const { friends } = useLoadedAppState();
  const locked = useAppLocked();
  const friendId = share?.friendId ?? startingWith;
  const stillFriends = !friendId || friends.some((f) => f.id === friendId);

  useEffect(() => {
    if (!stillFriends) stopSharing();
  }, [stillFriends]);
  useEffect(() => setSharingCovered(locked), [locked]);
  useEffect(() => stopSharing, []);
  return null;
}

const fill = StyleSheet.create({ flex: { flex: 1 } });

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  bar: { backgroundColor: colors.successSoft, paddingTop: spacing.xs },
  row: {
    width: '100%',
    maxWidth: maxWidth.page,
    alignSelf: 'center',
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.gutter,
  },
  open: { flex: 1, minHeight: 36, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs },
  text: { color: colors.successDark, fontSize: fontSize.body, fontWeight: '700' },
  stop: { minHeight: 36, justifyContent: 'center', borderRadius: radius.button, paddingHorizontal: spacing.md },
  stopText: { color: colors.redDark, fontSize: fontSize.body, fontWeight: '700' },
});
