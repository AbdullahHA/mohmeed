import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from '../Text';
import BottomSheet from '../BottomSheet';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';

// The ones the server accepts.
const EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

export type MenuAction = { icon: keyof typeof Ionicons.glyphMap; label: string; danger?: boolean; onPress: () => void };

type Props = {
  /** The message as one line. */
  preview: string;
  myReaction?: string;
  onReact?: (emoji: string) => void;
  actions: MenuAction[];
  onClose: () => void;
};

/** What a long press on a message opens, the same in every chat. */
export default function MessageMenu({ preview, myReaction, onReact, actions, onClose }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const pick = (action: () => void) => () => {
    onClose();
    action();
  };
  return (
    <BottomSheet title="الرسالة" subtitle={preview.length > 80 ? `${preview.slice(0, 80)}…` : preview} onClose={onClose}>
      {onReact ? (
        <View style={styles.emojis}>
          {EMOJIS.map((emoji) => (
            <TouchableOpacity
              key={emoji}
              style={[styles.emoji, myReaction === emoji && styles.emojiOn]}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`تفاعل ${emoji}`}
              accessibilityState={{ selected: myReaction === emoji }}
              onPress={pick(() => onReact(emoji))}
            >
              <Text style={styles.emojiText} maxFontSizeMultiplier={1.2}>{emoji}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
      <View>
        {actions.map((action) => (
          <TouchableOpacity key={action.label} style={styles.action} activeOpacity={0.7} accessibilityRole="button" onPress={pick(action.onPress)}>
            <Ionicons name={action.icon} size={iconSize.md} color={action.danger ? colors.redDark : colors.text} />
            <Text style={[styles.actionText, action.danger && styles.danger]}>{action.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </BottomSheet>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  emojis: { flexDirection: 'row-reverse', justifyContent: 'space-between' },
  emoji: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: 'transparent' },
  emojiOn: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  emojiText: { fontSize: fontSize.heading },
  action: { minHeight: 48, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md },
  actionText: { flex: 1, color: colors.text, fontSize: fontSize.subtitle, fontWeight: '600', textAlign: 'right' },
  danger: { color: colors.redDark },
});
