import React, { useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import PickChatSheet, { type PickedChat } from '../components/chat/PickChatSheet';
import { PLACE_TYPE_LABELS, type Place } from '../data/places';
import { useContent } from '../context/ContentContext';
import { Alert } from '../lib/alert';
import { logEvent } from '../lib/analytics';
import { chatBox, sendMessage } from '../lib/chatOutbox';
import { encodePlaceShareMessage, placeShareText } from '../lib/placeShare';
import type { RootStackParamList } from '../navigation/types';
import { useRequireAccount } from './useRequireAccount';

/** Opens one of the person's chats. */
export function useOpenChat() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  return ({ kind, id }: Pick<PickedChat, 'kind' | 'id'>) => {
    if (kind === 'direct') navigation.navigate('FriendChat', { friendId: id });
    else if (kind === 'trip') navigation.navigate('GroupChat', { tripId: id }, { pop: true });
    else navigation.navigate('CommunityChat', { communityId: id });
  };
}

/** Sends something from anywhere in the app to a friend, a trip or a community. Render `sheet`. */
export function useSendToChat() {
  const { cityOf } = useContent();
  const { requireAccount } = useRequireAccount();
  const openChat = useOpenChat();
  const [sending, setSending] = useState<{ title: string; textFor: (kind: PickedChat['kind']) => string } | null>(null);

  const pick = async (chat: PickedChat) => {
    if (!sending) return;
    setSending(null);
    const sent = await sendMessage(chatBox({ kind: chat.kind, id: chat.id }), { text: sending.textFor(chat.kind) });
    Alert.alert(
      sent ? 'انرسل' : 'ما انرسل',
      sent ? `وصل «${chat.title}».` : `بتلقاه في محادثة «${chat.title}»، اضغط عليه للإعادة.`,
      [
        { text: 'تمام', style: 'cancel' },
        { text: 'افتح المحادثة', onPress: () => openChat(chat) },
      ]
    );
  };

  return {
    sendText: (title: string, text: string) => requireAccount('chat', () => setSending({ title, textFor: () => text })),
    sendPlace: (place: Place) =>
      requireAccount('chat', () => {
        logEvent('place_shared', { placeId: place.id });
        const about = [PLACE_TYPE_LABELS[place.type], cityOf(place.destinationId)?.name].filter(Boolean).join('، ');
        setSending({
          title: `أرسل «${place.name}» لمين؟`,
          textFor: (kind) => (kind === 'direct' ? encodePlaceShareMessage(place.id) : placeShareText(place, about)),
        });
      }),
    sheet: sending ? <PickChatSheet title={sending.title} onPick={pick} onClose={() => setSending(null)} /> : null,
  };
}
