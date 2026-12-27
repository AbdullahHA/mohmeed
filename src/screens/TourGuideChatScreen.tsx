import React, { useEffect, useMemo, useState } from 'react';
import { SafeAreaView, StyleSheet } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { HeaderButton } from '../components/BackButton';
import ChatHeader from '../components/chat/ChatHeader';
import ChatThread from '../components/chat/ChatThread';
import PersonAvatar from '../components/PersonAvatar';
import type { ThemeColors } from '../theme/colors';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useChats } from '../context/ChatsContext';
import { useContent } from '../context/ContentContext';
import { useTheme } from '../context/ThemeContext';
import { useChat } from '../hooks/useChat';
import { useContentReport } from '../hooks/useContentReport';
import { useMuteChat } from '../hooks/useMuteChat';
import { Alert } from '../lib/alert';
import { maybeRequestPushPermission } from '../lib/pushNotifications';
import { supabase } from '../lib/supabase';
import { toName } from '../lib/toName';
import { findDestinationByName } from '../lib/tripDestination';
import { formatTripDateRange, sortTrips, tripPhase } from '../lib/tripDates';
import type { RootStackParamList } from '../navigation/types';

export default function TourGuideChatScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { conversationId, guideId, guideName, asGuide } = useRoute<RouteProp<RootStackParamList, 'TourGuideChat'>>().params;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { session } = useAuth();
  const { reportUser, trips } = useAppState();
  const { cityOf, allDestinations } = useContent();
  const { find } = useChats();
  const userId = session?.user.id ?? '';
  const chat = useChat({
    kind: 'guide',
    id: conversationId,
    guide: asGuide ? { role: 'guide', senderId: guideId } : { role: 'tourist', senderId: userId },
  });
  const mute = useMuteChat('guide', conversationId);
  const report = useContentReport();
  const [otherId, setOtherId] = useState<string | null>(null);
  const [cityId, setCityId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    supabase
      .from('tour_guide_conversations')
      .select('tourist_user_id,guide:tour_guides(applicant_id,destination_id)')
      .eq('id', conversationId)
      .maybeSingle()
      .then(({ data }) => {
        const row = data as unknown as { tourist_user_id: string; guide: { applicant_id: string | null; destination_id: string } | null } | null;
        if (!active) return;
        setOtherId((asGuide ? row?.tourist_user_id : row?.guide?.applicant_id) ?? null);
        setCityId(row?.guide?.destination_id ?? null);
      });
    return () => {
      active = false;
    };
  }, [conversationId, asGuide]);

  // Their nearest trip to the guide's city says when they need one.
  const city = cityOf(cityId)?.name;
  const trip = sortTrips(trips.filter((t) => findDestinationByName(allDestinations, t.destination)?.id === cityId)).find((t) => ['upcoming', 'ongoing'].includes(tripPhase(t)));
  const starters = [
    city && trip
      ? `هلا، عندي رحلة ${toName(city)} ${formatTripDateRange(trip.startDate, trip.endDate)}. عندك وقت فيها؟`
      : 'هلا، أبي أرتب جولة معك. متى عندك وقت؟',
    'كم سعر الجولة، ووش يشمل؟',
    'معي عائلة، وش تنصحني فيه؟',
  ];

  const openOptions = () =>
    Alert.alert(guideName, undefined, [
      { text: mute.label, onPress: mute.choose },
      ...(otherId
        ? [
            {
              text: 'إبلاغ',
              onPress: () =>
                report.report({
                  userId: otherId,
                  name: guideName,
                  label: guideName,
                  submit: (reason) => reportUser(otherId, `محادثة مرشد: ${reason}`),
                }),
            },
            {
              text: 'حظر',
              style: 'destructive' as const,
              onPress: () => report.block({ userId: otherId, name: guideName }, () => navigation.goBack()),
            },
          ]
        : []),
      { text: 'إلغاء', style: 'cancel' },
    ]);

  return (
    <SafeAreaView style={styles.container}>
      <ChatHeader
        title={guideName}
        subtitle={asGuide ? 'مسافر' : 'مرشد سياحي'}
        avatar={<PersonAvatar avatarUrl={find('guide', conversationId)?.photo} name={guideName} size={40} />}
        onPress={
          asGuide
            ? otherId
              ? () => navigation.navigate('UserProfile', { userId: otherId })
              : undefined
            : () => navigation.navigate('TourGuideProfile', { guideId })
        }
      >
        <HeaderButton icon="ellipsis-horizontal" label="خيارات المحادثة" onPress={openOptions} />
      </ChatHeader>
      <ChatThread
        chat={chat}
        other={{ id: otherId, name: guideName }}
        placeholder="اكتب رسالتك..."
        emptyText={asGuide ? `ابدأ المحادثة مع ${guideName}` : 'اختر بداية وعدّل عليها، أو اكتب رسالتك'}
        starters={asGuide ? undefined : starters}
        onSent={() => {
          if (!asGuide) void maybeRequestPushPermission(userId, 'انرسلت رسالتك. فعّل الإشعارات عشان يوصلك رد المرشد.');
        }}
      />
      {report.sheet}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
});
