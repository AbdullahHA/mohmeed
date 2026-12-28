import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import Text from './Text';
import { colors as light, fontSize, iconSize, maxWidth, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useSheetSides } from '../lib/columns';
import { useAppLocked } from '../lib/appLock';
import { setAlertHandler, type AlertButton, type AlertIcon } from '../lib/alert';

type Payload = { id: number; title: string; message?: string; buttons: AlertButton[]; icon: AlertIcon | null };

// Mounted once near the app root; src/lib/alert.ts hands every alert to it.
export default function AlertHost() {
  // A queue, so an alert raised while another is open waits its turn instead
  // of replacing it.
  const [queue, setQueue] = useState<Payload[]>([]);
  const payload = queue[0];
  const locked = useAppLocked();

  useEffect(() => {
    let nextId = 0;
    setAlertHandler((title, message, buttons, icon) => {
      // The keyboard would otherwise cover the message.
      Keyboard.dismiss();
      nextId += 1;
      const entry = { id: nextId, title, message, buttons, icon };
      setQueue((prev) => [...prev, entry]);
    });
    return () => setAlertHandler(null);
  }, []);

  // One raised or still open behind the Face ID lock shows after it.
  if (!payload || locked) return null;

  const close = (button?: AlertButton) => {
    setQueue((prev) => prev.filter((p) => p.id !== payload.id));
    button?.onPress?.();
  };
  // Tapping outside or going back means "cancel". With nothing to cancel, it
  // only closes a message that has a single button.
  const dismissButton = payload.buttons.find((b) => b.style === 'cancel') ?? (payload.buttons.length === 1 ? payload.buttons[0] : null);
  const dismiss = () => {
    if (dismissButton) close(dismissButton);
  };

  const content = <Sheet key={payload.id} payload={payload} onClose={close} onDismiss={dismiss} />;

  // iOS refuses to present a second Modal while a sheet's Modal is open or
  // still closing, which would swallow alerts raised from inside sheets.
  // FullWindowOverlay sits above everything without being "presented".
  if (Platform.OS === 'ios') {
    return <FullWindowOverlay key={payload.id}>{content}</FullWindowOverlay>;
  }
  return (
    <Modal transparent animationType="none" visible statusBarTranslucent navigationBarTranslucent onRequestClose={dismiss}>
      {content}
    </Modal>
  );
}

function Sheet({ payload, onClose, onDismiss }: { payload: Payload; onClose: (button: AlertButton) => void; onDismiss: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const sides = useSheetSides();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const shown = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((still) => {
        if (!cancelled) Animated.timing(shown, { toValue: 1, duration: still ? 0 : 220, useNativeDriver: true }).start();
      });
    return () => {
      cancelled = true;
    };
  }, [shown]);

  const { title, message, icon } = payload;
  const cancel = payload.buttons.filter((b) => b.style === 'cancel');
  const actions = payload.buttons.filter((b) => b.style !== 'cancel');
  // One thing to do gets the full color. A list of actions stays light, so no
  // choice looks like the recommended one.
  const list = actions.length > 1;
  const danger = icon === 'alert-circle-outline' || (!list && actions.some((b) => b.style === 'destructive'));

  return (
    <View style={[styles.root, sides]} accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, styles.overlay, { opacity: shown }]}>
        <Pressable style={styles.fill} onPress={onDismiss} accessible={false} />
      </Animated.View>
      <Animated.View
        style={[
          styles.sheet,
          { maxHeight: height * 0.85, paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.md },
          { transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [height * 0.5, 0] }) }] },
        ]}
        accessibilityRole="alert"
      >
        <ScrollView style={styles.scroll} contentContainerStyle={styles.body} bounces={false} showsVerticalScrollIndicator={false}>
          {icon ? (
            <View style={[styles.icon, danger && styles.iconDanger]}>
              <Ionicons name={icon} size={iconSize.xl} color={danger ? colors.redDark : colors.primaryInk} />
            </View>
          ) : null}
          {title ? <Text style={styles.title}>{title}</Text> : null}
          {message ? <Text style={styles.message}>{message}</Text> : null}
        </ScrollView>
        <View style={styles.buttons}>
          {[...actions, ...cancel].map((button, index) => {
            const isCancel = button.style === 'cancel';
            const destructive = button.style === 'destructive';
            return (
              <TouchableOpacity
                key={`${button.text ?? 'btn'}-${index}`}
                style={[
                  styles.button,
                  destructive && styles.buttonDestructive,
                  list && styles.buttonSoft,
                  list && destructive && styles.buttonDestructiveSoft,
                  isCancel && styles.buttonCancel,
                ]}
                activeOpacity={0.85}
                accessibilityRole="button"
                onPress={() => onClose(button)}
              >
                <Text
                  style={[
                    styles.buttonText,
                    list && styles.buttonTextSoft,
                    list && destructive && styles.buttonTextDestructive,
                    isCancel && styles.buttonTextCancel,
                  ]}
                >
                  {button.text ?? 'موافق'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </Animated.View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
    fill: { flex: 1 },
    overlay: { backgroundColor: colors.overlay },
    sheet: {
      width: '100%',
      maxWidth: maxWidth.sheet,
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.sheet,
      borderTopRightRadius: radius.sheet,
      paddingTop: spacing.xl,
      paddingHorizontal: spacing.xl,
    },
    scroll: { flexGrow: 0, flexShrink: 1 },
    body: { alignItems: 'center', gap: spacing.sm },
    icon: {
      width: 72,
      height: 72,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.sm,
    },
    iconDanger: { backgroundColor: colors.redSoft },
    title: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'center' },
    message: { color: colors.textMuted, fontSize: fontSize.bodyLg, textAlign: 'center', lineHeight: 24 },
    buttons: { gap: spacing.sm, marginTop: spacing.xl },
    button: {
      backgroundColor: colors.primary,
      borderRadius: radius.button,
      minHeight: 50,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    buttonSoft: { backgroundColor: colors.primarySoft },
    // The light mode's red in both modes: white on the dark mode's is hard to read.
    buttonDestructive: { backgroundColor: light.red },
    buttonDestructiveSoft: { backgroundColor: colors.redSoft },
    buttonCancel: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    buttonText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'center' },
    buttonTextSoft: { color: colors.primaryInk },
    buttonTextDestructive: { color: colors.redDark },
    buttonTextCancel: { color: colors.text },
  });
