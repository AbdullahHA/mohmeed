import React, { useEffect, useMemo, useState } from 'react';
import { Keyboard, Modal, View, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import Text from './Text';
import { cardShadow, fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { setAlertHandler, type AlertButton } from '../lib/alert';

type Payload = { id: number; title: string; message?: string; buttons: AlertButton[] };

// Mounted once near the app root; src/lib/alert.ts hands every alert to it.
export default function AlertHost() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  // A queue, so an alert raised while another is open waits its turn instead
  // of replacing it.
  const [queue, setQueue] = useState<Payload[]>([]);
  const payload = queue[0];

  useEffect(() => {
    let nextId = 0;
    setAlertHandler((title, message, buttons) => {
      // The keyboard would otherwise cover the lower half of the dialog.
      Keyboard.dismiss();
      nextId += 1;
      const entry = { id: nextId, title, message, buttons };
      setQueue((prev) => [...prev, entry]);
    });
    return () => setAlertHandler(null);
  }, []);

  if (!payload) return null;

  const close = (button?: AlertButton) => {
    setQueue((prev) => prev.filter((p) => p.id !== payload.id));
    button?.onPress?.();
  };

  const cancelButton = payload.buttons.find((b) => b.style === 'cancel');
  // Same rule as the system alert: two buttons sit side by side, more stack
  // with cancel at the bottom.
  const stacked = payload.buttons.length > 2;
  const buttons = stacked
    ? [...payload.buttons.filter((b) => b.style !== 'cancel'), ...payload.buttons.filter((b) => b.style === 'cancel')]
    : payload.buttons;

  const content = (
    <View style={styles.overlay} accessibilityViewIsModal>
      <View style={styles.card} accessibilityRole="alert">
        {payload.title ? <Text style={styles.title}>{payload.title}</Text> : null}
        {payload.message ? <Text style={styles.message}>{payload.message}</Text> : null}
        <View style={[styles.buttons, !stacked && styles.buttonsRow]}>
          {buttons.map((button, index) => {
            const cancel = button.style === 'cancel';
            const destructive = button.style === 'destructive';
            return (
              <TouchableOpacity
                key={`${button.text ?? 'btn'}-${index}`}
                style={[
                  styles.button,
                  !stacked && styles.buttonInRow,
                  stacked && styles.buttonSoft,
                  destructive && (stacked ? styles.buttonDestructiveSoft : styles.buttonDestructive),
                  cancel && styles.buttonCancel,
                ]}
                activeOpacity={0.85}
                accessibilityRole="button"
                onPress={() => close(button)}
              >
                <Text
                  style={[
                    styles.buttonText,
                    stacked && styles.buttonTextSoft,
                    destructive && stacked && styles.buttonTextDestructive,
                    cancel && styles.buttonTextCancel,
                  ]}
                >
                  {button.text ?? 'موافق'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </View>
  );

  // iOS refuses to present a second Modal while a sheet's Modal is open or
  // still closing, which would swallow alerts raised from inside sheets.
  // FullWindowOverlay sits above everything without being "presented".
  if (Platform.OS === 'ios') {
    return <FullWindowOverlay key={payload.id}>{content}</FullWindowOverlay>;
  }
  return (
    <Modal transparent animationType="fade" visible statusBarTranslucent onRequestClose={() => close(cancelButton)}>
      {content}
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    overlay: { flex: 1, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
    card: {
      width: '100%',
      maxWidth: 360,
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      padding: spacing.xl,
      ...cardShadow,
    },
    title: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'center' },
    message: {
      color: colors.textMuted,
      fontSize: fontSize.bodyLg,
      textAlign: 'center',
      lineHeight: 22,
      marginTop: spacing.sm,
    },
    buttons: { gap: spacing.sm, marginTop: spacing.section },
    buttonsRow: { flexDirection: 'row-reverse' },
    button: {
      backgroundColor: colors.primary,
      borderRadius: radius.button,
      minHeight: 48,
      paddingHorizontal: spacing.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    buttonInRow: { flex: 1 },
    buttonSoft: { backgroundColor: colors.primarySoft },
    buttonDestructive: { backgroundColor: colors.red },
    buttonDestructiveSoft: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.red },
    buttonCancel: { backgroundColor: colors.surfaceAlt },
    buttonText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'center' },
    buttonTextSoft: { color: colors.primaryInk },
    buttonTextDestructive: { color: colors.redDark },
    buttonTextCancel: { color: colors.text },
  });
