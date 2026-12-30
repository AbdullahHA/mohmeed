import { useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAuth } from '../context/AuthContext';
import { Alert } from '../lib/alert';
import { supabase } from '../lib/supabase';
import type { TourGuideRow } from '../lib/tourGuides';
import type { RootStackParamList } from '../navigation/types';
import { useRequireAccount } from './useRequireAccount';

/** Opens the traveler's conversation with a guide, starting it the first time. */
export function useGuideChat() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { session } = useAuth();
  const { requireAccount } = useRequireAccount();
  const [starting, setStarting] = useState(false);

  const start = async (guide: TourGuideRow) => {
    const touristId = session?.user.id;
    if (!touristId) return;
    setStarting(true);
    try {
      const find = async () => {
        const { data } = await supabase
          .from('tour_guide_conversations')
          .select('id')
          .eq('tourist_user_id', touristId)
          .eq('guide_id', guide.id)
          .maybeSingle();
        return data?.id as string | undefined;
      };
      let conversationId = await find();
      if (!conversationId) {
        const { data: created } = await supabase
          .from('tour_guide_conversations')
          .insert({ tourist_user_id: touristId, guide_id: guide.id })
          .select('id')
          .single();
        // Unique (tourist_user_id, guide_id): a double tap could have added the
        // row first, so look again rather than failing.
        conversationId = (created?.id as string | undefined) ?? (await find());
      }
      if (!conversationId) {
        Alert.alert('ما قدرنا نبدأ المحادثة', 'حاول مرة ثانية.');
        return;
      }
      navigation.navigate('TourGuideChat', { conversationId, guideId: guide.id, guideName: guide.full_name });
    } finally {
      setStarting(false);
    }
  };

  return { starting, openGuideChat: (guide: TourGuideRow) => requireAccount('guideChat', () => start(guide)) };
}
