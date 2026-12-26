import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, SafeAreaView, StyleSheet, TouchableOpacity, View } from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import EmptyState from '../components/EmptyState';
import PersonAvatar from '../components/PersonAvatar';
import { supabase } from '../lib/supabase';
import { loadMyGuideApplication } from '../lib/tourGuides';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Row = {
  id: string;
  guideId: string;
  /** The other person's account. */
  personId: string | null;
  asGuide: boolean;
  name: string;
  avatarUrl: string | null;
  lastMessage: string | null;
  at: string;
};

/** Every guide conversation the user is part of, as a traveler or as the guide. */
export default function TourGuideInboxScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { session } = useAuth();
  const userId = session?.user.id;
  const { blockedUserIds } = useAppState();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    setLoadError(false);
    try {
      const mine = await loadMyGuideApplication(userId);
      // Filtered here as well as by RLS: staff accounts can read every
      // conversation, and this list is only about the user's own.
      const filter = mine
        ? `tourist_user_id.eq.${userId},guide_id.eq.${mine.id}`
        : `tourist_user_id.eq.${userId}`;
      const { data, error } = await supabase
        .from('tour_guide_conversations')
        .select(
          'id,guide_id,tourist_user_id,last_message_at,guide:tour_guides(full_name,photo_url,applicant_id),tourist:profiles(name,avatar_url),messages:tour_guide_messages(body,created_at)'
        )
        .or(filter)
        .order('last_message_at', { ascending: false })
        .order('created_at', { referencedTable: 'tour_guide_messages', ascending: false })
        .limit(1, { referencedTable: 'tour_guide_messages' });
      if (error) throw error;
      setRows(
        ((data ?? []) as any[])
          .map((c) => {
            const asGuide = c.tourist_user_id !== userId;
            return {
              id: c.id,
              guideId: c.guide_id,
              personId: (asGuide ? c.tourist_user_id : c.guide?.applicant_id) ?? null,
              asGuide,
              name: (asGuide ? c.tourist?.name : c.guide?.full_name) ?? (asGuide ? 'مسافر' : 'مرشد غير متاح حاليًا'),
              avatarUrl: (asGuide ? c.tourist?.avatar_url : c.guide?.photo_url) ?? null,
              lastMessage: c.messages?.[0]?.body ?? null,
              at: c.last_message_at,
            };
          })
          // Opening a chat creates the conversation; a guide only needs the
          // ones where the traveler actually wrote something.
          .filter((r) => !r.asGuide || r.lastMessage)
      );
    } catch {
      setLoadError(true);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const shown = rows?.filter((r) => !r.personId || !blockedUserIds.includes(r.personId)) ?? null;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>محادثات المرشدين</Text>
        <HeaderSpacer />
      </View>

      {loadError ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="ما قدرنا نحمّلها"
          subtitle="تأكد من الاتصال وحاول مرة ثانية."
          actionLabel="إعادة المحاولة"
          onAction={load}
        />
      ) : shown === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primaryInk} />
        </View>
      ) : shown.length === 0 ? (
        <EmptyState
          icon="chatbubbles-outline"
          title="ما فيه محادثات للحين"
          subtitle="محادثاتك مع المرشدين بتظهر هنا."
        />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(r) => r.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.row}
              activeOpacity={0.8}
              onPress={() =>
                navigation.navigate('TourGuideChat', {
                  conversationId: item.id,
                  guideId: item.guideId,
                  guideName: item.name,
                  asGuide: item.asGuide,
                })
              }
            >
              <PersonAvatar avatarUrl={item.avatarUrl} name={item.name} size={48} />
              <View style={styles.rowText}>
                <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
                <Text style={styles.last} numberOfLines={1}>{item.lastMessage ?? 'ابدأ المحادثة'}</Text>
              </View>
              <View style={styles.meta}>
                <Text style={styles.date}>
                  {new Date(item.at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'short' })}
                </Text>
                <Text style={styles.role}>{item.asGuide ? 'مسافر' : 'مرشد'}</Text>
              </View>
            </TouchableOpacity>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    header: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
    list: { padding: spacing.lg, gap: spacing.sm },
    row: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: spacing.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      padding: spacing.md,
    },
    rowText: { flex: 1 },
    name: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
    last: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right', marginTop: spacing.xxs },
    meta: { alignItems: 'flex-start', gap: spacing.xxs },
    date: { color: colors.textFaint, fontSize: fontSize.small },
    role: { color: colors.primaryInk, fontSize: fontSize.small, fontWeight: '700' },
  });
