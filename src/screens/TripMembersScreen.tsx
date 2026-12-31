import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import { PersonName } from '../components/TeamBadge';
import BackButton, { HeaderButton, HeaderSpacer } from '../components/BackButton';
import DangerButton from '../components/DangerButton';
import MenuSheet, { type MenuItem } from '../components/MenuSheet';
import OfflineBar from '../components/OfflineBar';
import PersonAvatar from '../components/PersonAvatar';
import TripInviteButtons from '../components/trip/TripInviteButtons';
import TripPersonSheet from '../components/trip/TripPersonSheet';
import TripWebCard from '../components/trip/TripWebCard';
import { TripNotFound } from '../components/NotFound';
import { Alert } from '../lib/alert';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useRegion } from '../context/RegionContext';
import { useTripMembers, type TripMember } from '../hooks/useTripMembers';
import { formatAmount, tripCurrency, walletBalances } from '../lib/tripExpenses';
import { personLabel } from '../lib/tripPeople';
import type { TripMemberRole, TripPerson } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'TripMembers'>;

const ROLE_LABELS: Record<TripMemberRole, string> = { organizer: 'منظّم الرحلة', member: 'عضو', viewer: 'يشوف بس' };
const ROLE_ACTIONS: Record<TripMemberRole, { label: string; detail: string; icon: MenuItem['icon'] }> = {
  organizer: { label: 'خله منظّم', detail: 'يعدّل ويضيف أعضاء', icon: 'key-outline' },
  member: { label: 'خله يعدّل', detail: 'يضيف ويغيّر في الجدول والمصاريف', icon: 'pencil-outline' },
  viewer: { label: 'خله يشوف بس', detail: 'ما يقدر يغيّر شي', icon: 'eye-outline' },
};

/** The browser page works only with the current code. */
const NEW_LINK_NOTE = 'اللي يفتحون الرحلة من المتصفح يحتاجون الرابط الجديد.';

/** Who is on the trip, calling more people to it, and taking someone out. */
export default function TripMembersScreen() {
  const navigation = useNavigation<Nav>();
  const { tripId, leave } = useRoute<Route>().params;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { profile } = useAuth();
  const { currency: phoneCurrency } = useRegion();
  const { trips, friends, addMember, removeMember, resetTripCode, leaveTrip, deleteTrip, transferTrip, removeTripPerson, loadTrips } =
    useAppState();
  const trip = trips.find((t) => t.id === tripId);
  const { members, roleOf, changeRole, nameOf, isOrganizer, isViewer, isOwner } = useTripMembers(trip);
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const scroll = useRef<React.ElementRef<typeof ScrollView>>(null);
  /** Choosing who the trip is handed to; `leave` when that's the way out of it. */
  const [handing, setHanding] = useState<'stay' | 'leave' | null>(null);
  const [heirId, setHeirId] = useState<string | null>(null);
  /** The person open in the sheet, or a new one. */
  const [editing, setEditing] = useState<TripPerson | 'new' | null>(null);
  const [menu, setMenu] = useState<{ title: string; items: MenuItem[] } | null>(null);

  // Before 0095 none of this is there.
  const hasPeople = trip?.webOpen !== undefined;
  useFocusEffect(
    useCallback(() => {
      if (hasPeople) loadTrips({ quiet: true });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [hasPeople])
  );

  // «اطلع من الرحلة» in the trip's own menu asks here.
  const askToLeave = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (leave) askToLeave.current?.();
  }, [leave]);

  if (!trip) return <TripNotFound />;

  const people = trip.people ?? [];
  const others = members.filter((m) => m.id !== trip.ownerId);
  const heir = others.find((m) => m.id === heirId);
  const personalTasks = trip.checklist.flatMap((item) => {
    const person = people.find((p) => p.id === item.personId);
    return person ? [{ item, person }] : [];
  });
  const invitable = friends.filter((f) => !trip.memberIds.includes(f.id));

  const run = async (key: string, action: () => Promise<{ error: string | null }>) => {
    if (busy) return false;
    setBusy(key);
    const { error } = await action();
    setBusy(null);
    if (error) Alert.alert('ما تم التغيير', error);
    return !error;
  };

  const setRole = (member: TripMember, role: TripMemberRole) =>
    run(member.id, async () => ({
      error: (await changeRole(member.id, role)) ? null : `ما قدرنا نغيّر دور ${member.name}. تأكد من الاتصال وحاول مرة ثانية.`,
    }));

  const memberMenu = (member: TripMember): MenuItem[] => [
    ...(['viewer', 'member', 'organizer'] as const)
      .filter((role) => role !== roleOf(member.id))
      .map((role) => ({ ...ROLE_ACTIONS[role], onPress: () => void setRole(member, role) })),
    { icon: 'person-remove-outline', label: 'إزالة من الرحلة', danger: true, onPress: () => confirmRemove(member) },
  ];

  /** What someone still owes on this trip and is still owed, or null when nothing is open. */
  const openMoney = (personId: string, owes: string, isOwed: string): string | null => {
    const [sides] = walletBalances([trip], personId, phoneCurrency);
    if (!sides) return null;
    const { symbol } = tripCurrency(trip, phoneCurrency);
    const parts = [
      sides.owedByMe > 0 ? `${owes} ${formatAmount(sides.owedByMe)} ${symbol}` : null,
      sides.owedToMe > 0 ? `${isOwed} ${formatAmount(sides.owedToMe)} ${symbol}` : null,
    ].filter(Boolean);
    return parts.length > 0 ? `باقي ${parts.join(' و')}` : null;
  };

  const confirmRemove = (member: TripMember) => {
    const money = openMoney(member.id, `على ${member.name}`, `ل${member.name}`);
    const note = money ? `\n\n${money} من مصاريف الرحلة. الحساب يبقى عندكم، وما يطلع عند ${member.name}.` : '';
    Alert.alert(`إزالة ${member.name}؟`, `ما يقدر يشوف الرحلة ولا محادثتها. ويتغير رمز الدعوة عشان ما يرجع بالقديم.${note}`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'إزالة', style: 'destructive', onPress: () => run(member.id, () => removeMember(trip.id, member.id)) },
    ]);
  };

  const confirmNewCode = () => {
    Alert.alert('رمز جديد؟', `الرمز القديم ورابطه يوقفون. أعضاء الرحلة ما يتأثرون.${trip.webOpen ? ` ${NEW_LINK_NOTE}` : ''}`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'رمز جديد', onPress: () => run('code', () => resetTripCode(trip.id)) },
    ]);
  };

  const startHanding = (then: 'stay' | 'leave') => {
    setHanding(then);
    setHeirId(others.length === 1 ? others[0].id : null);
    scroll.current?.scrollTo({ y: 0, animated: true });
  };

  const confirmTransfer = () => {
    if (!heir) return;
    Alert.alert(
      `تسليم التنظيم إلى ${heir.name}؟`,
      `المواعيد والميزانية وحذف الرحلة تصير بيد ${heir.name}، وأنت تبقى عضو في الرحلة.${trip.isPublished ? ' وينشال جدولها من «رحلات جاهزة».' : ''}`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'سلّم التنظيم',
          onPress: async () => {
            if (!(await run('transfer', () => transferTrip(trip.id, heir.id)))) return;
            const leaving = handing === 'leave';
            setHanding(null);
            if (leaving) confirmLeave('تم التسليم. تطلع الحين؟');
            else Alert.alert('تم التسليم', `${heir.name} الآن منظّم الرحلة. تقدر تطلع منها متى ما تبي.`);
          },
        },
      ]
    );
  };

  const handleLeave = () => {
    if (!isOwner) confirmLeave();
    else if (others.length === 0) {
      Alert.alert('ما فيه أحد يستلم الرحلة', 'أنت لحالك فيها. ادعُ أحد يستلم التنظيم، أو احذف الرحلة من آخر هذي الصفحة.');
    } else {
      Alert.alert('سلّم التنظيم أول', 'أنت منظّم الرحلة. اختر عضو يستلمها، وبعدها تقدر تطلع.', [
        { text: 'إلغاء', style: 'cancel' },
        { text: 'اختر المنظّم الجديد', onPress: () => startHanding('leave') },
      ]);
    }
  };

  askToLeave.current = handleLeave;

  const confirmRemoveGuest = (guest: TripPerson) => {
    Alert.alert(`إزالة ${guest.name}؟`, `ينحذف الاسم والتصويت من الرحلة، ويتغير رمز الدعوة. ${NEW_LINK_NOTE}`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'إزالة', style: 'destructive', onPress: () => run(guest.id, () => removeTripPerson(trip.id, guest)) },
    ]);
  };

  const confirmLeave = (title = 'تطلع من هذي الرحلة؟') => {
    const family = people.some((p) => p.addedBy === profile?.id) ? ' واللي أضفتهم بدون حساب يطلعون معك.' : '';
    const money = profile ? openMoney(profile.id, 'عليك', 'لك') : null;
    const note = money ? `\n\n${money} من مصاريفها. إذا طلعت ما تقدر تشوف الحساب ولا تسجّل السداد.` : '';
    Alert.alert(title, `ما تقدر تشوف جدولها إلا لو دعوك مرة ثانية.${family}${note}`, [
      { text: 'إلغاء', style: 'cancel' },
      ...(money
        ? [{ text: 'شف المصاريف', onPress: () => navigation.navigate('TripDetail', { tripId: trip.id, tab: 'budget' }) }]
        : []),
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

  const confirmDelete = () => {
    Alert.alert(
      'حذف الرحلة نهائيًا؟',
      `بتنحذف «${trip.title}» بجدولها ومصاريفها ومستنداتها ومحادثتها${trip.memberIds.length > 1 ? ' عندك وعند كل الأعضاء' : ''}. ما تقدر ترجعها.`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حذف الرحلة',
          style: 'destructive',
          onPress: async () => {
            if (await run('delete', () => deleteTrip(trip.id))) navigation.navigate('MainTabs', { screen: 'Trips' });
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>أعضاء الرحلة</Text>
        <HeaderSpacer />
      </View>
      <OfflineBar />
      <ScrollView ref={scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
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
                  onPress={() => navigation.navigate('UserProfile', { userId: member.id })}
                >
                  <PersonAvatar avatarUrl={member.avatarUrl} name={member.name} size={44} />
                  <View style={styles.personText}>
                    <PersonName userId={isSelf ? null : member.id} style={styles.name} numberOfLines={1}>{isSelf ? 'أنت' : member.name}</PersonName>
                    <Text style={styles.role}>{ROLE_LABELS[roleOf(member.id)]}</Text>
                  </View>
                </TouchableOpacity>
                {removable && busy === member.id ? (
                  <ActivityIndicator color={colors.primaryInk} />
                ) : removable ? (
                  <HeaderButton icon="ellipsis-horizontal" label={`خيارات ${member.name}`} onPress={() => setMenu({ title: member.name, items: memberMenu(member) })} />
                ) : null}
                {isSelf && isOwner && hasPeople && others.length > 0 && !handing ? (
                  <TouchableOpacity
                    style={styles.addButton}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    disabled={busy !== null}
                    onPress={() => startHanding('stay')}
                  >
                    <Text style={styles.addButtonText}>سلّم التنظيم</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })}
          {people.map((person) => {
            const isWeb = person.source === 'web';
            const canEdit = !isWeb && !isViewer;
            return (
              <View key={person.id} style={[styles.row, styles.rowBorder]}>
                <TouchableOpacity
                  style={styles.person}
                  activeOpacity={0.7}
                  disabled={!canEdit}
                  accessibilityRole={canEdit ? 'button' : 'text'}
                  accessibilityLabel={`${person.name}، ${personLabel(person)}`}
                  onPress={() => setEditing(person)}
                >
                  <PersonAvatar size={44} style={styles.noAccount} />
                  <View style={styles.personText}>
                    <Text style={styles.name} numberOfLines={1}>{person.name}</Text>
                    <Text style={styles.role}>{personLabel(person)}</Text>
                  </View>
                  {canEdit ? <Ionicons name="pencil" size={iconSize.sm} color={colors.textMuted} /> : null}
                </TouchableOpacity>
                {isWeb && isOrganizer ? (
                  <HeaderButton
                    icon="ellipsis-horizontal"
                    label={`خيارات ${person.name}`}
                    onPress={() =>
                      setMenu({
                        title: person.name,
                        items: [{ icon: 'person-remove-outline', label: 'إزالة من الرحلة', danger: true, onPress: () => confirmRemoveGuest(person) }],
                      })
                    }
                  />
                ) : null}
              </View>
            );
          })}
        </View>

        {handing && isOwner && others.length > 0 ? (
          <View style={[styles.list, styles.handing]}>
            <Text style={styles.handingTitle}>مين يستلم التنظيم؟</Text>
            {others.map((member) => {
              const selected = member.id === heir?.id;
              return (
                <TouchableOpacity
                  key={member.id}
                  style={[styles.row, styles.rowBorder]}
                  activeOpacity={0.7}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  onPress={() => setHeirId(member.id)}
                >
                  <PersonAvatar avatarUrl={member.avatarUrl} name={member.name} size={40} />
                  <Text style={[styles.name, styles.personText]} numberOfLines={1}>{member.name}</Text>
                  <Ionicons
                    name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                    size={iconSize.lg}
                    color={selected ? colors.primaryInk : colors.textFaint}
                  />
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              style={[styles.handButton, (!heir || busy !== null) && styles.disabled]}
              activeOpacity={0.85}
              accessibilityRole="button"
              disabled={!heir || busy !== null}
              onPress={confirmTransfer}
            >
              {busy === 'transfer' ? (
                <ActivityIndicator size="small" color={colors.textOnPrimary} />
              ) : (
                <Ionicons name="key-outline" size={iconSize.md} color={colors.textOnPrimary} />
              )}
              <Text style={styles.handButtonText}>{heir ? `سلّم ${heir.name} التنظيم` : 'اختر عضو'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.handCancel} activeOpacity={0.7} accessibilityRole="button" onPress={() => setHanding(null)}>
              <Text style={styles.handCancelText}>إلغاء</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {hasPeople && !isViewer ? (
          <TouchableOpacity style={styles.addPerson} activeOpacity={0.8} accessibilityRole="button" onPress={() => setEditing('new')}>
            <Ionicons name="add" size={iconSize.md} color={colors.primaryInk} />
            <Text style={styles.addPersonText}>أضف شخص بدون حساب</Text>
          </TouchableOpacity>
        ) : null}

        {personalTasks.length > 0 ? (
          <>
            <Text style={styles.sectionTitle}>التجهيز حسب الشخص</Text>
            <View style={styles.list}>
              {personalTasks.map(({ item, person }, index) => (
                <View key={item.id} style={[styles.row, styles.task, index > 0 && styles.rowBorder]}>
                  <Ionicons
                    name={item.done ? 'checkmark-circle' : 'ellipse-outline'}
                    size={iconSize.md}
                    color={item.done ? colors.success : colors.textFaint}
                  />
                  <View style={styles.personText}>
                    <Text style={styles.taskTitle}>{item.title}</Text>
                    <Text style={styles.role}>يخص {person.name}</Text>
                  </View>
                  {item.assigneeId && trip.memberIds.includes(item.assigneeId) ? (
                    <Text style={styles.role}>{item.assigneeId === profile?.id ? 'عليك' : `على ${nameOf(item.assigneeId)}`}</Text>
                  ) : null}
                </View>
              ))}
            </View>
          </>
        ) : null}

        <Text style={styles.sectionTitle}>ادعُ أصدقاءك</Text>
        <View style={styles.codeCard}>
          <TouchableOpacity
            style={styles.codeButton}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="انسخ رمز الدعوة"
            onPress={async () => {
              await Clipboard.setStringAsync(trip.shareCode);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            <Text style={styles.codeLabel}>{copied ? 'تم النسخ' : 'رمز الدعوة'}</Text>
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
              <Text style={styles.newCodeText}>رمز جديد</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <TripInviteButtons trip={trip} />
        <TripWebCard trip={trip} canSwitch={isOwner} />

        {isOrganizer && invitable.length > 0 ? (
          <>
            <Text style={styles.sectionTitle}>أضف من أصدقائك</Text>
            <View style={styles.list}>
              {invitable.map((friend, index) => (
                <View key={friend.id} style={[styles.row, index > 0 && styles.rowBorder]}>
                  <View style={styles.person}>
                    <PersonAvatar avatarUrl={friend.avatarUrl} name={friend.name} size={44} />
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

        {!isOwner || hasPeople ? (
          <DangerButton label="اطلع من الرحلة" icon="exit-outline" style={styles.leave} disabled={busy !== null} onPress={handleLeave} />
        ) : null}
        {isOwner ? (
          <DangerButton label="حذف الرحلة" icon="trash-outline" style={hasPeople ? styles.delete : styles.leave} disabled={busy !== null} onPress={confirmDelete} />
        ) : null}
      </ScrollView>
      {menu ? <MenuSheet {...menu} onClose={() => setMenu(null)} /> : null}
      {editing ? <TripPersonSheet trip={trip} person={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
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
  delete: { marginTop: spacing.sm },
  noAccount: { backgroundColor: colors.surfaceAlt },
  handing: { marginTop: spacing.md, paddingVertical: spacing.md },
  handingTitle: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'right', marginBottom: spacing.sm },
  handButton: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 48,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  handButtonText: { flexShrink: 1, color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700', textAlign: 'center' },
  handCancel: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  handCancelText: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '600' },
  disabled: { opacity: 0.5 },
  addPerson: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 48,
    marginTop: spacing.md,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  addPersonText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  task: { minHeight: 52 },
  taskTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right' },
});
