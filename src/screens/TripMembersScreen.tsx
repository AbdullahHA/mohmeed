import React, { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import DangerButton from '../components/DangerButton';
import OfflineBar from '../components/OfflineBar';
import PersonAvatar from '../components/PersonAvatar';
import TripInviteButtons from '../components/trip/TripInviteButtons';
import { TripNotFound } from '../components/NotFound';
import { Alert } from '../lib/alert';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useTripMembers, type TripMember, type TripMemberRole } from '../hooks/useTripMembers';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'TripMembers'>;

const ROLE_LABELS: Record<TripMemberRole, string> = { organizer: 'منظّم الرحلة', member: 'عضو', viewer: 'مشاهد' };
const ROLE_ACTIONS: Record<TripMemberRole, string> = {
  organizer: 'خلّه منظّم (يعدّل ويضيف أعضاء)',
  member: 'خلّه عضو (يعدّل على الرحلة)',
  viewer: 'خلّه مشاهد (يشوف بس)',
};

/** Who is on the trip, calling more people to it, and taking someone out. */
export default function TripMembersScreen() {
  const navigation = useNavigation<Nav>();
  const { tripId } = useRoute<Route>().params;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { profile } = useAuth();
  const { trips, friends, addMember, removeMember, resetTripCode, leaveTrip } = useAppState();
  const trip = trips.find((t) => t.id === tripId);
  const { members, roleOf, changeRole, isOrganizer, isOwner } = useTripMembers(trip);
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!trip) return <TripNotFound />;

  const invitable = friends.filter((f) => !trip.memberIds.includes(f.id));

  const run = async (key: string, action: () => Promise<{ error: string | null }>) => {
    if (busy) return false;
    setBusy(key);
    const { error } = await action();
    setBusy(null);
    if (error) Alert.alert('صار خطأ', error);
    return !error;
  };

  const openMember = (member: TripMember) => {
    const viewProfile = () => navigation.navigate('UserProfile', { userId: member.id });
    if (!isOrganizer || member.id === trip.ownerId) {
      viewProfile();
      return;
    }
    const current = roleOf(member.id);
    Alert.alert(member.name, `دوره بالرحلة: ${ROLE_LABELS[current]}`, [
      { text: 'عرض الملف الشخصي', onPress: viewProfile },
      ...(Object.keys(ROLE_ACTIONS) as TripMemberRole[])
        .filter((role) => role !== current)
        .map((role) => ({
          text: ROLE_ACTIONS[role],
          onPress: async () => {
            if (!(await changeRole(member.id, role))) Alert.alert('تعذّر تغيير الدور', 'حاول مرة ثانية.');
          },
        })),
      { text: 'إلغاء', style: 'cancel' as const },
    ]);
  };

  const confirmRemove = (member: TripMember) => {
    Alert.alert(`إزالة ${member.name}؟`, 'ما يقدر يشوف الرحلة ولا محادثتها. ويتغير كود الدعوة عشان ما يرجع بالقديم.', [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'إزالة', style: 'destructive', onPress: () => run(member.id, () => removeMember(trip.id, member.id)) },
    ]);
  };

  const confirmNewCode = () => {
    Alert.alert('كود جديد؟', 'الكود القديم ورابطه يوقفون. أعضاء الرحلة ما يتأثرون.', [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'كود جديد', onPress: () => run('code', () => resetTripCode(trip.id)) },
    ]);
  };

  const confirmLeave = () => {
    Alert.alert('تطلع من هذي الرحلة؟', 'ما تقدر تشوف جدولها إلا لو دعوك مرة ثانية.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'اطلع',
        style: 'destructive',
        onPress: async () => {
          // The trip's own page can't be shown any more, so leave it too.
          if (await run('leave', () => leaveTrip(trip.id))) navigation.navigate('MainTabs', { screen: 'Trips' });
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>أعضاء الرحلة</Text>
        <HeaderSpacer />
      </View>
      <OfflineBar />
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.list}>
          {members.map((member, index) => {
            const isSelf = member.id === profile?.id;
            const removable = isOrganizer && !isSelf && member.id !== trip.ownerId;
            return (
              <View key={member.id} style={[styles.row, index > 0 && styles.rowBorder]}>
                <TouchableOpacity
                  style={styles.person}
                  activeOpacity={0.7}
                  disabled={isSelf}
                  accessibilityRole="button"
                  accessibilityLabel={isSelf ? 'أنت' : member.name}
                  onPress={() => openMember(member)}
                >
                  <PersonAvatar avatarUrl={member.avatarUrl} size={44} />
                  <View style={styles.personText}>
                    <Text style={styles.name} numberOfLines={1}>{isSelf ? 'أنت' : member.name}</Text>
                    <Text style={styles.role}>{ROLE_LABELS[roleOf(member.id)]}</Text>
                  </View>
                </TouchableOpacity>
                {removable ? (
                  <DangerButton
                    label="إزالة"
                    icon="person-remove-outline"
                    small
                    disabled={busy !== null}
                    onPress={() => confirmRemove(member)}
                  />
                ) : null}
              </View>
            );
          })}
        </View>

        <Text style={styles.sectionTitle}>ادعُ أصدقاءك</Text>
        <View style={styles.codeCard}>
          <TouchableOpacity
            style={styles.codeButton}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="انسخ كود الدعوة"
            onPress={async () => {
              await Clipboard.setStringAsync(trip.shareCode);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            <Text style={styles.codeLabel}>{copied ? 'تم النسخ' : 'كود الدعوة'}</Text>
            <View style={styles.codeRow}>
              <Text style={styles.code} maxFontSizeMultiplier={1.4}>{trip.shareCode}</Text>
              <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={iconSize.sm} color={copied ? colors.successDark : colors.primaryInk} />
            </View>
          </TouchableOpacity>
          {isOrganizer ? (
            <TouchableOpacity style={styles.newCode} activeOpacity={0.8} accessibilityRole="button" disabled={busy !== null} onPress={confirmNewCode}>
              {busy === 'code' ? (
                <ActivityIndicator size="small" color={colors.text} />
              ) : (
                <Ionicons name="refresh" size={iconSize.sm} color={colors.text} />
              )}
              <Text style={styles.newCodeText}>كود جديد</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <TripInviteButtons trip={trip} />

        {isOrganizer && invitable.length > 0 ? (
          <>
            <Text style={styles.sectionTitle}>أضف من أصدقائك</Text>
            <View style={styles.list}>
              {invitable.map((friend, index) => (
                <View key={friend.id} style={[styles.row, index > 0 && styles.rowBorder]}>
                  <View style={styles.person}>
                    <PersonAvatar avatarUrl={friend.avatarUrl} size={44} />
                    <Text style={[styles.name, styles.personText]} numberOfLines={1}>{friend.name}</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.addButton}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={`أضف ${friend.name}`}
                    disabled={busy !== null}
                    onPress={() => run(friend.id, () => addMember(trip.id, friend.id))}
                  >
                    {busy === friend.id ? (
                      <ActivityIndicator size="small" color={colors.textOnSoft} />
                    ) : (
                      <Text style={styles.addButtonText}>أضف</Text>
                    )}
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          </>
        ) : null}

        {!isOwner ? (
          <DangerButton label="اطلع من الرحلة" icon="exit-outline" style={styles.leave} disabled={busy !== null} onPress={confirmLeave} />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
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
  body: { padding: spacing.gutter, paddingBottom: spacing.xxl },
  list: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.card,
    paddingHorizontal: spacing.md,
  },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  person: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  personText: { flex: 1 },
  name: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  role: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
  sectionTitle: {
    color: colors.text,
    fontSize: fontSize.title,
    fontWeight: '700',
    textAlign: 'right',
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  codeCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.card,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  codeButton: { flex: 1 },
  codeLabel: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
  codeRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm, marginTop: 2 },
  code: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', letterSpacing: 2 },
  newCode: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: radius.tag,
    backgroundColor: colors.surfaceAlt,
  },
  newCodeText: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  addButton: {
    minWidth: 64,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.tag,
    backgroundColor: colors.primarySoft,
  },
  addButtonText: { color: colors.textOnSoft, fontSize: fontSize.body, fontWeight: '700' },
  leave: { marginTop: spacing.xl },
});
