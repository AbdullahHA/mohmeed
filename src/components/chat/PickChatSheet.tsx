import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import BottomSheet from '../BottomSheet';
import IconTile from '../IconTile';
import PersonAvatar from '../PersonAvatar';
import PlaceImage from '../PlaceImage';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useAppState } from '../../context/AppState';
import { useChats } from '../../context/ChatsContext';
import { useTheme } from '../../context/ThemeContext';
import type { ChatKind } from '../../lib/chats';
import type { RootStackParamList } from '../../navigation/types';

export type PickedChat = { kind: Exclude<ChatKind, 'guide'>; id: string; title: string };

type Props = {
  title: string;
  onPick: (chat: PickedChat) => void;
  onClose: () => void;
};

/** Friends, trips and communities in one list, for sending something or starting a chat. */
export default function PickChatSheet({ title, onPick, onClose }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { friends, trips, communities } = useAppState();
  const { find } = useChats();

  type Row = PickedChat & { icon: React.ReactNode; note?: string };
  // Whoever was talked to last comes first.
  const recent = (rows: Row[]) => rows.sort((a, b) => (find(b.kind, b.id)?.lastAt ?? 0) - (find(a.kind, a.id)?.lastAt ?? 0));
  const groups: { label: string; rows: Row[] }[] = [
    {
      label: 'أصدقاء',
      rows: recent(friends.map((f) => ({ kind: 'direct', id: f.id, title: f.name, note: `@${f.username}`, icon: <PersonAvatar avatarUrl={f.avatarUrl} name={f.name} size={40} /> }))),
    },
    {
      label: 'رحلات',
      rows: recent(trips.map((t) => ({ kind: 'trip', id: t.id, title: t.title, note: t.destination, icon: <PlaceImage source={t.coverImage} style={styles.cover} /> }))),
    },
    {
      label: 'مجتمعات',
      rows: recent(
        communities.filter((c) => c.joined).map((c) => ({ kind: 'community', id: c.id, title: c.name, icon: <IconTile emoji={c.emoji} color={c.color} size={40} /> }))
      ),
    },
  ];

  return (
    <BottomSheet title={title} onClose={onClose}>
      {groups.map((group) =>
        group.rows.length > 0 ? (
          <View key={group.label}>
            <Text style={styles.label}>{group.label}</Text>
            {group.rows.map((row) => (
              <TouchableOpacity key={row.id} style={styles.row} activeOpacity={0.7} accessibilityRole="button" onPress={() => onPick(row)}>
                {row.icon}
                <View style={styles.text}>
                  <Text style={styles.name} numberOfLines={1}>{row.title}</Text>
                  {row.note ? <Text style={styles.note} numberOfLines={1}>{row.note}</Text> : null}
                </View>
                <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
              </TouchableOpacity>
            ))}
          </View>
        ) : null
      )}
      {friends.length === 0 ? (
        <TouchableOpacity
          style={styles.row}
          activeOpacity={0.7}
          accessibilityRole="button"
          onPress={() => {
            onClose();
            navigation.navigate('AddFriend');
          }}
        >
          <Ionicons name="person-add-outline" size={iconSize.lg} color={colors.primaryInk} />
          <Text style={styles.add}>أضف أصدقاءك عشان تراسلهم</Text>
        </TouchableOpacity>
      ) : null}
    </BottomSheet>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  label: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  row: { minHeight: 56, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md },
  cover: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  text: { flex: 1 },
  name: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  note: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
  add: { flex: 1, color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
});
