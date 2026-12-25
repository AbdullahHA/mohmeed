import { isMuted, useChats } from '../context/ChatsContext';
import { Alert } from '../lib/alert';
import type { ChatKind } from '../lib/chats';

/** «كتم» for one chat: an hour, a day, for good, or back on. */
export function useMuteChat(kind: ChatKind, chatId: string) {
  const { find, mute } = useChats();
  const muted = isMuted(find(kind, chatId));
  const set = async (minutes: number | null) => {
    if (!(await mute(kind, chatId, minutes))) Alert.alert('ما انحفظ', 'تأكد من الاتصال وحاول مرة ثانية.');
  };
  const choose = () =>
    muted
      ? void set(0)
      : Alert.alert('كتم الإشعارات', 'تبقى الرسائل توصلك، بس بدون إشعار.', [
          { text: 'ساعة', onPress: () => void set(60) },
          { text: 'يوم', onPress: () => void set(60 * 24) },
          { text: 'دايم', onPress: () => void set(null) },
          { text: 'إلغاء', style: 'cancel' },
        ]);
  return { muted, choose, label: muted ? 'شغّل الإشعارات' : 'كتم الإشعارات' };
}
