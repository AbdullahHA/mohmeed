import React, { forwardRef, useMemo } from 'react';
import { ActivityIndicator, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from '../Text';
import SendIcon from '../SendIcon';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';

export type Attach = { icon: keyof typeof Ionicons.glyphMap; label: string; busy?: boolean; onPress: () => void };

type Props = {
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  placeholder: string;
  /** Sending has to wait, e.g. for سند to finish. */
  waiting?: boolean;
  attach?: Attach;
  replyingTo?: { name: string; text: string } | null;
  onCancelReply?: () => void;
};

// The server's own limit for one message.
const MAX_LENGTH = 4000;

/** Where a message is written, in every chat and with سند. */
const Composer = forwardRef<React.ElementRef<typeof TextInput>, Props>(function Composer(
  { value, onChange, onSend, placeholder, waiting, attach, replyingTo, onCancelReply },
  ref
) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const off = !value.trim() || !!waiting;
  return (
    <View style={styles.wrap}>
      {replyingTo ? (
        <View style={styles.reply}>
          <View style={styles.replyText}>
            <Text style={styles.replyName} numberOfLines={1}>رد على {replyingTo.name}</Text>
            <Text style={styles.replyQuote} numberOfLines={1}>{replyingTo.text}</Text>
          </View>
          <TouchableOpacity hitSlop={12} accessibilityRole="button" accessibilityLabel="إلغاء الرد" onPress={onCancelReply}>
            <Ionicons name="close" size={iconSize.md} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      ) : null}
      <View style={styles.row}>
        {attach ? (
          <TouchableOpacity
            style={styles.attach}
            activeOpacity={0.8}
            disabled={attach.busy}
            accessibilityRole="button"
            accessibilityLabel={attach.label}
            onPress={attach.onPress}
          >
            {attach.busy ? (
              <ActivityIndicator size="small" color={colors.primaryInk} />
            ) : (
              <Ionicons name={attach.icon} size={iconSize.lg} color={colors.textMuted} />
            )}
          </TouchableOpacity>
        ) : null}
        <TextInput
          ref={ref}
          style={styles.input}
          placeholder={placeholder}
          placeholderTextColor={colors.textFaint}
          value={value}
          onChangeText={onChange}
          textAlign="right"
          multiline
          maxLength={MAX_LENGTH}
        />
        <TouchableOpacity
          style={[styles.send, off && styles.sendOff]}
          activeOpacity={0.8}
          disabled={off}
          accessibilityRole="button"
          accessibilityLabel="إرسال"
          accessibilityState={{ disabled: off }}
          hitSlop={4}
          onPress={onSend}
        >
          <SendIcon color={colors.textOnPrimary} />
        </TouchableOpacity>
      </View>
    </View>
  );
});

export default Composer;

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  wrap: { borderTopWidth: 1, borderTopColor: colors.border },
  reply: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surfaceAlt,
  },
  replyText: { flex: 1 },
  replyName: { color: colors.primaryInk, fontSize: fontSize.small, fontWeight: '700', textAlign: 'right' },
  replyQuote: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
  row: { flexDirection: 'row-reverse', alignItems: 'flex-end', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  attach: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    maxHeight: 120,
    backgroundColor: colors.surface,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    color: colors.text,
    fontSize: fontSize.bodyLg,
  },
  send: { width: 44, height: 44, borderRadius: radius.button, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  sendOff: { opacity: 0.45 },
});
