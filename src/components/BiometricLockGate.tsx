import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AppState as RNAppState,
  Image,
  Keyboard,
  Modal,
  Platform,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import Text from './Text';
import { Ionicons } from '@expo/vector-icons';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { setAppLocked } from '../lib/appLock';
import { hideSplash } from '../lib/splash';
import { authenticateWithBiometrics, getBiometricLockEnabled, isBiometricAvailable } from '../lib/biometric';

/**
 * Asks for Face ID on opening the app and on coming back to it. The first time,
 * nothing of the app exists until it's unlocked. After that the lock covers the
 * app instead of removing it, so the open screen and what's being typed stay.
 */
export default function BiometricLockGate({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const [lockEnabled, setLockEnabled] = useState<boolean | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [authenticating, setAuthenticating] = useState(false);
  // Set by the first unlock, and stays.
  const [opened, setOpened] = useState(false);
  const appStateRef = useRef(RNAppState.currentState);

  const checkLockPreference = async () => {
    const [enabled, available] = await Promise.all([getBiometricLockEnabled(), isBiometricAvailable()]);
    setLockEnabled(enabled && available);
  };

  useEffect(() => {
    checkLockPreference();
    const subscription = RNAppState.addEventListener('change', (nextState) => {
      if (appStateRef.current?.match(/active/) && nextState === 'background') {
        if (lockEnabled) setUnlocked(false);
        // The switch in Settings may have changed since the app opened.
        void checkLockPreference();
      }
      appStateRef.current = nextState;
    });
    return () => subscription.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockEnabled]);

  const tryUnlock = async () => {
    setAuthenticating(true);
    const success = await authenticateWithBiometrics();
    setAuthenticating(false);
    if (success) setUnlocked(true);
  };

  useEffect(() => {
    if (lockEnabled && !unlocked) {
      void hideSplash();
      if (RNAppState.currentState !== 'background') tryUnlock();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockEnabled]);

  const locked = lockEnabled === true && !unlocked;
  const open = lockEnabled !== null && !locked;
  if (open && !opened) setOpened(true);

  // Before anything is drawn, so an alert never shows over the lock.
  useLayoutEffect(() => {
    setAppLocked(locked);
    if (locked) Keyboard.dismiss();
  }, [locked]);

  const lock = (
    <View style={styles.container} accessibilityViewIsModal>
      <View style={styles.logoBadge}>
        <Image source={require('../../assets/icon.png')} style={styles.logo} resizeMode="contain" />
      </View>
      <Ionicons name="lock-closed" size={iconSize.xl} color={colors.primaryInk} style={styles.lockIcon} />
      <Text style={styles.title}>يلا نسافر مقفّل</Text>
      <Text style={styles.subtitle}>افتحه ببصمة الوجه أو بصمة الإصبع</Text>
      <TouchableOpacity style={styles.unlockButton} activeOpacity={0.85} onPress={tryUnlock} disabled={authenticating}>
        <Ionicons name="finger-print" size={iconSize.md} color={colors.textOnPrimary} />
        <Text style={styles.unlockText}>{authenticating ? 'جاري التحقق...' : 'فتح'}</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <>
      {opened || open ? (
        <View
          style={[styles.app, locked && styles.appHidden]}
          pointerEvents={locked ? 'none' : 'auto'}
          accessibilityElementsHidden={locked}
          importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}
          aria-hidden={locked}
        >
          {children}
        </View>
      ) : null}
      {locked ? (opened ? <OverEverything>{lock}</OverEverything> : lock) : null}
    </>
  );
}

/** Above the app's own sheets and full-screen pages too, which are drawn
 * outside its view. AlertHost explains why iPhone doesn't use a Modal. */
function OverEverything({ children }: { children: React.ReactNode }) {
  if (Platform.OS === 'ios') return <FullWindowOverlay>{children}</FullWindowOverlay>;
  return (
    <Modal visible animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => {}}>
      {children}
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  app: { flex: 1 },
  appHidden: { opacity: 0 },
  container: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  logoBadge: { width: 64, height: 64, borderRadius: radius.lg, overflow: 'hidden', marginBottom: spacing.lg },
  logo: { width: '100%', height: '100%' },
  lockIcon: { marginBottom: spacing.sm },
  title: { color: colors.text, fontSize: fontSize.title, fontWeight: '700' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.body, marginTop: spacing.xs, marginBottom: spacing.xl },
  unlockButton: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  unlockText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
});
