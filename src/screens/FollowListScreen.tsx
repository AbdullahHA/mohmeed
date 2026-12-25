import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, SafeAreaView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import { PersonName } from '../components/TeamBadge';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import EmptyState from '../components/EmptyState';
import PersonAvatar from '../components/PersonAvatar';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { Alert } from '../lib/alert';
import type { FollowPerson } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'FollowList'>;

/** Fewer than this are quicker to look through than to search. */
const SEARCH_FROM = 20;

export default function FollowListScreen() {
  const navigation = useNavigation<Nav>();
  const { userId, mode } = useRoute<Route>().params;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { loadFollowList, followingIds, followUser, unfollowUser } = useAppState();
  const { profile } = useAuth();
  const { requireAccount } = useRequireAccount();
  const [people, setPeople] = useState<FollowPerson[]>([]);
  /** How many match in all, beyond the ones loaded. */
  const [total, setTotal] = useState(0);
  const [state, setState] = useState<'loading' | 'failed' | 'ready'>('loading');
  const [more, setMore] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [query, setQuery] = useState('');
  const [searchable, setSearchable] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const requestRef = useRef(0);
  const search = query.trim();
  const mine = userId === profile?.id;
  const followers = mode === 'followers';

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    setState('loading');
    setMore('idle');
    try {
      const page = await loadFollowList(userId, mode, search, 0);
      if (request !== requestRef.current) return;
      setPeople(page.people);
      setTotal(page.total);
      if (!search) setSearchable(page.total > SEARCH_FROM);
      setState('ready');
    } catch {
      if (request === requestRef.current) setState('failed');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, mode, search]);

  useEffect(() => {
    const timer = setTimeout(load, search ? 300 : 0);
    return () => {
      clearTimeout(timer);
      requestRef.current++;
    };
  }, [load, search]);

  const loadMore = async () => {
    if (state !== 'ready' || more === 'loading' || people.length >= total) return;
    const request = requestRef.current;
    setMore('loading');
    try {
      const page = await loadFollowList(userId, mode, search, people.length);
      if (request !== requestRef.current) return;
      setPeople((shown) => [...shown, ...page.people.filter((p) => !shown.some((s) => s.id === p.id))]);
      // Nobody left: some of them unfollowed since the first page.
      if (page.people.length === 0) setTotal(people.length);
      setMore('idle');
    } catch {
      if (request === requestRef.current) setMore('failed');
    }
  };

  const setFollowing = async (person: FollowPerson, follow: boolean) => {
    setBusyId(person.id);
    const { error } = await (follow ? followUser(person.id) : unfollowUser(person.id));
    setBusyId(null);
    if (error) Alert.alert('صار خطأ', error);
  };

  const toggleFollow = (person: FollowPerson) =>
    requireAccount('follow', () => {
      if (!followingIds.includes(person.id)) {
        void setFollowing(person, true);
        return;
      }
      Alert.alert(`إلغاء متابعة ${person.name}؟`, 'وتقدر ترجع تتابع بأي وقت.', [
        { text: 'رجوع', style: 'cancel' },
        { text: 'إلغاء المتابعة', style: 'destructive', onPress: () => void setFollowing(person, false) },
      ]);
    });

  const empty = search
    ? { title: 'ما لقينا هالاسم', subtitle: 'جرّب جزء من الاسم أو اسم المستخدم.' }
    : followers
      ? mine
        ? { title: 'ما عندك متابعين للحين', subtitle: 'شارك رابط ملفك من صفحة حسابي، واللي يعجبه يتابعك' }
        : { title: 'ما فيه متابعين للحين', subtitle: '' }
      : mine
        ? { title: 'ما تتابع أحد للحين', subtitle: 'تابع مسافرين يعجبونك، وتطلع لك صورهم في الرئيسية' }
        : { title: 'القائمة فاضية للحين', subtitle: '' };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>{followers ? 'المتابعين' : mine ? 'أتابعهم' : 'يتابع'}</Text>
        <HeaderSpacer />
      </View>
      {searchable ? (
        <TextInput
          style={styles.search}
          value={query}
          onChangeText={setQuery}
          placeholder="ابحث بالاسم"
          placeholderTextColor={colors.textFaint}
          accessibilityLabel="ابحث بالاسم"
          autoCorrect={false}
        />
      ) : null}

      {state === 'loading' ? (
        <View style={styles.centerState}>
          <ActivityIndicator color={colors.primaryInk} />
        </View>
      ) : state === 'failed' ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="ما قدرنا نحمّلها"
          subtitle="تأكد من النت وحاول مرة ثانية."
          actionLabel="حاول مرة ثانية"
          onAction={load}
        />
      ) : people.length === 0 ? (
        <EmptyState icon="people-outline" {...empty} />
      ) : (
        <FlatList
          data={people}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          onEndReached={() => {
            if (more === 'idle') void loadMore();
          }}
          onEndReachedThreshold={0.5}
          ListFooterComponent={
            more === 'loading' ? (
              <ActivityIndicator color={colors.primaryInk} />
            ) : more === 'failed' ? (
              <TouchableOpacity style={styles.retry} activeOpacity={0.7} accessibilityRole="button" onPress={loadMore}>
                <Text style={styles.retryText}>ما قدرنا نحمّل الباقي. حاول مرة ثانية</Text>
              </TouchableOpacity>
            ) : undefined
          }
          renderItem={({ item }) => {
            const following = followingIds.includes(item.id);
            return (
              <View style={styles.row}>
                <TouchableOpacity
                  style={styles.person}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  onPress={() => navigation.push('UserProfile', { userId: item.id })}
                >
                  <PersonAvatar avatarUrl={item.avatarUrl} name={item.name} size={44} />
                  <View style={styles.words}>
                    <PersonName userId={item.id} style={styles.name}>{item.name}</PersonName>
                    <Text style={styles.username}>{item.isFriend ? 'من أصدقائك' : `@${item.username}`}</Text>
                  </View>
                </TouchableOpacity>
                {item.id === profile?.id ? null : (
                  <TouchableOpacity
                    style={[styles.follow, following && styles.following]}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={following ? `متابَع، ${item.name}` : `متابعة ${item.name}`}
                    disabled={busyId === item.id}
                    onPress={() => toggleFollow(item)}
                  >
                    {busyId === item.id ? (
                      <ActivityIndicator size="small" color={colors.primaryInk} />
                    ) : (
                      <Text style={[styles.followText, following && { color: colors.textMuted }]}>{following ? 'متابَع' : 'متابعة'}</Text>
                    )}
                  </TouchableOpacity>
                )}
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center' },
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
  search: {
    minHeight: 48,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    color: colors.text,
    fontSize: fontSize.subtitle,
    textAlign: 'right',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.button,
  },
  list: { padding: spacing.lg, gap: spacing.sm },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  person: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md },
  words: { flex: 1, alignItems: 'flex-end' },
  name: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  username: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
  follow: {
    minWidth: 80,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    backgroundColor: colors.primarySoft,
  },
  following: { backgroundColor: colors.surfaceAlt },
  followText: { color: colors.textOnSoft, fontSize: fontSize.body, fontWeight: '700' },
  retry: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  retryText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
});
