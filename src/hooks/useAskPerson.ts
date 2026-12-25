import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { Alert } from '../lib/alert';
import type { RootStackParamList } from '../navigation/types';
import { useRequireAccount } from './useRequireAccount';

type Person = { id: string; name: string; username: string };

/** Opens the chat with someone, `draft` written and waiting to be sent. Only
 * friends can write to each other, so anyone else is offered the request. */
export function useAskPerson() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { profile } = useAuth();
  const { friends, incomingRequests, outgoingRequests, addFriend } = useAppState();
  const { requireAccount } = useRequireAccount();

  const request = async (person: Person) => {
    const { error } = await addFriend(person.username);
    if (error) Alert.alert('صار خطأ', error);
  };

  return (person: Person, draft?: string) =>
    requireAccount('friend', () => {
      if (person.id === profile?.id) return;
      if (friends.some((f) => f.id === person.id)) {
        navigation.navigate('FriendChat', { friendId: person.id, draft });
        return;
      }
      const theyAsked = incomingRequests.some((r) => r.id === person.id);
      if (!theyAsked && outgoingRequests.some((r) => r.id === person.id)) {
        Alert.alert('طلبك وصل', `أول ما يقبل ${person.name} صداقتك تقدر ترسل له.`);
        return;
      }
      Alert.alert(
        'المحادثة بين الأصدقاء',
        theyAsked ? `${person.name} أرسل لك طلب صداقة. اقبله وتقدر تسأل.` : `أول ما تصيرون أصدقاء تقدر تسأل ${person.name}.`,
        [
          { text: 'مو الحين', style: 'cancel' },
          { text: theyAsked ? 'اقبل الطلب' : 'أرسل طلب صداقة', onPress: () => void request(person) },
        ]
      );
    });
}
