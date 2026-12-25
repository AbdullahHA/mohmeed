import React, { useMemo } from 'react';
import { Pressable, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import PersonAvatar from '../PersonAvatar';
import PollMessageCard from '../PollMessageCard';
import { PersonName } from '../TeamBadge';
import ChatPhoto from './ChatPhoto';
import SharedPlaceCard from './SharedPlaceCard';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import type { Place } from '../../data/places';
import type { Reaction } from '../../hooks/useChat';
import type { Person } from '../../hooks/usePeople';
import { currentAccount } from '../../lib/accountData';
import { parsePollMessage, photoOf } from '../../lib/chatMedia';
import type { Message } from '../../lib/chats';
import { clockTime } from '../../lib/chatTime';
import { parseLocationShareMessage } from '../../lib/locationShare';
import { messagePreview } from '../../lib/messagePreview';
import { parsePlaceShare } from '../../lib/placeShare';
import type { RootStackParamList } from '../../navigation/types';

type Props = {
  message: Message;
  /** Who wrote it, in a chat with several people. */
  author?: Person;
  /** Their first message in a row shows the name, the last one the photo. */
  showName?: boolean;
  showAvatar?: boolean;
  quote?: { name: string; text: string } | null;
  reactions?: Reaction[];
  /** The other person in a private chat, for their live location. */
  friendId?: string;
  onLongPress: () => void;
  onRetry: () => void;
  onReact: (emoji: string) => void;
  onAddPlace: (place: Place) => void;
};

/** One message, the same in every chat. */
export default function MessageBubble({
  message,
  author,
  showName,
  showAvatar,
  quote,
  reactions = [],
  friendId,
  onLongPress,
  onRetry,
  onReact,
  onAddPlace,
}: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { mine, text, status } = message;
  const ink = mine ? styles.textMine : null;

  const photo = photoOf(message);
  const pollId = parsePollMessage(text);
  const place = parsePlaceShare(text);
  const location = parseLocationShareMessage(text);

  const openAuthor = author ? () => navigation.navigate('UserProfile', { userId: author.id }) : undefined;

  const content = () => {
    if (photo) return <ChatPhoto photo={photo} onLongPress={onLongPress} />;
    if (pollId) return <PollMessageCard pollId={pollId} meId={currentAccount() ?? ''} onLongPress={onLongPress} />;
    if (place) return <SharedPlaceCard placeId={place.placeId} name={place.name} mine={mine} onAdd={onAddPlace} onLongPress={onLongPress} />;
    if (location && friendId) {
      const ended = Date.now() >= location.expiresAtMs;
      return (
        <TouchableOpacity
          style={styles.location}
          activeOpacity={0.85}
          accessibilityRole="button"
          disabled={ended}
          onLongPress={onLongPress}
          onPress={() => navigation.navigate('LocationView', { channel: location.channel, friendId, expiresAtMs: location.expiresAtMs })}
        >
          <Ionicons name="location" size={iconSize.sm} color={mine ? colors.textOnPrimary : colors.primaryInk} />
          <Text style={[styles.text, ink]}>{ended ? 'انتهت مشاركة الموقع' : mine ? 'تشارك موقعك' : 'موقع مباشر · اضغط للتتبع'}</Text>
        </TouchableOpacity>
      );
    }
    return <Text style={[styles.text, ink]}>{text}</Text>;
  };

  const counts = [...new Set(reactions.map((r) => r.emoji))].map((emoji) => ({
    emoji,
    count: reactions.filter((r) => r.emoji === emoji).length,
    mine: reactions.some((r) => r.emoji === emoji && r.personId === currentAccount()),
  }));

  return (
    <View style={[styles.row, mine && styles.rowMine]}>
      {!mine && author ? (
        <TouchableOpacity style={styles.avatar} activeOpacity={0.7} disabled={!showAvatar} hitSlop={8} accessibilityRole="button" accessibilityLabel={`ملف ${author.name}`} onPress={openAuthor}>
          {showAvatar ? <PersonAvatar avatarUrl={author.avatarUrl} name={author.name} size={AVATAR} /> : null}
        </TouchableOpacity>
      ) : null}
      <View style={[styles.column, mine && styles.columnMine]}>
        <Pressable
          style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}
          accessibilityHint={status === 'failed' ? 'اضغط للإعادة' : 'اضغط مطوّل للخيارات'}
          onLongPress={onLongPress}
          onPress={status === 'failed' ? onRetry : undefined}
        >
          {!mine && author && showName ? (
            <PersonName userId={author.id} style={styles.name} numberOfLines={1}>{author.name}</PersonName>
          ) : null}
          {quote ? (
            <View style={[styles.quote, mine && styles.quoteMine]}>
              <Text style={[styles.quoteName, ink]} numberOfLines={1}>{quote.name}</Text>
              <Text style={[styles.quoteText, ink]} numberOfLines={2}>{messagePreview(quote.text)}</Text>
            </View>
          ) : null}
          {content()}
          <View style={styles.meta}>
            {status === 'sending' ? <Ionicons name="time-outline" size={iconSize.xs} color={colors.textOnPrimary} accessibilityLabel="تنرسل" /> : null}
            {status === 'failed' ? <Ionicons name="alert-circle" size={iconSize.xs} color={colors.textOnPrimary} /> : null}
            <Text style={[styles.time, mine && styles.timeMine]}>{clockTime(message.at)}</Text>
          </View>
        </Pressable>
        {status === 'failed' ? (
          <TouchableOpacity activeOpacity={0.7} accessibilityRole="button" hitSlop={8} onPress={onRetry}>
            <Text style={styles.failed}>{message.problem ? `${message.problem.replace(/\.$/, '')}. اضغط للإعادة` : 'ما انرسلت، اضغط للإعادة'}</Text>
          </TouchableOpacity>
        ) : null}
        {counts.length > 0 ? (
          <View style={[styles.reactions, mine && styles.reactionsMine]}>
            {counts.map((r) => (
              <TouchableOpacity
                key={r.emoji}
                style={[styles.reaction, r.mine && styles.reactionOn]}
                activeOpacity={0.7}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`${r.emoji} ${r.count}`}
                accessibilityState={{ selected: r.mine }}
                onPress={() => onReact(r.emoji)}
              >
                <Text style={styles.reactionText}>{r.emoji} {r.count}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const AVATAR = 28;

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  rowMine: { justifyContent: 'flex-end' },
  avatar: { width: AVATAR, height: AVATAR },
  column: { maxWidth: '80%', alignItems: 'flex-start' },
  columnMine: { alignItems: 'flex-end' },
  bubble: { maxWidth: '100%', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md },
  bubbleOther: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  bubbleMine: { backgroundColor: colors.primary },
  name: { color: colors.primaryInk, fontSize: fontSize.small, fontWeight: '700', textAlign: 'right', marginBottom: 2 },
  text: { color: colors.text, fontSize: fontSize.bodyLg, textAlign: 'right', lineHeight: 22 },
  textMine: { color: colors.textOnPrimary },
  quote: {
    borderRightWidth: 3,
    borderRightColor: colors.primaryInk,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    marginBottom: spacing.xs,
  },
  quoteMine: { borderRightColor: colors.textOnPrimary, backgroundColor: 'rgba(255,255,255,0.16)' },
  quoteName: { color: colors.primaryInk, fontSize: fontSize.small, fontWeight: '700', textAlign: 'right' },
  quoteText: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
  location: { minHeight: 36, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs },
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: 2 },
  time: { color: colors.textMuted, fontSize: fontSize.tiny },
  timeMine: { color: colors.textOnPrimary, opacity: 0.85 },
  failed: { color: colors.redDark, fontSize: fontSize.small, fontWeight: '600', textAlign: 'right', marginTop: spacing.xs },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  reactionsMine: { justifyContent: 'flex-end' },
  reaction: {
    minHeight: 26,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: radius.tag,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  reactionOn: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  reactionText: { color: colors.text, fontSize: fontSize.small, fontWeight: '600' },
});
