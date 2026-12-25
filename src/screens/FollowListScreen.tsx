import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, SafeAreaView, StyleSheet, TouchableOpacity, View } from 'react-native';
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
import type { Friend } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'FollowList'>;

export default function FollowListScreen() {
  const navigation = useNavigation<Nav>();
  const { params } = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { loadFollowers, loadFollowing } = useAppState();
  const { profile } = useAuth();
  const [list, setList] = useState<Friend[] | 'loading' | 'failed'>('loading');
  const requestRef = useRef(0);
  const mine = params.userId === profile?.id;
  const followers = params.mode === 'followers';

  const load = useCallback(() => {
    const request = ++requestRef.current;
    setList('loading');
    (followers ? loadFollowers : loadFollowing)(params.userId)
      .catch(() => 'failed' as const)
      .then((result) => {
        if (request === requestRef.current) setList(result);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.userId, followers]);

  useEffect(() => {
    load();
    return () => {
      requestRef.current++;
    };
  }, [load]);

  const empty = followers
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
        <Text style={styles.headerTitle}>{followers ? 'المتابعين' : mine ? 'أتابعهم' : 'يتابعهم'}</Text>
        <HeaderSpacer />
      </View>

      {list === 'loading' ? (
        <View style={styles.centerState}>
          <ActivityIndicator color={colors.primaryInk} />
        </View>
      ) : list === 'failed' ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="ما قدرنا نحمّل القائمة"
          subtitle="تأكد من اتصالك بالإنترنت وحاول مرة ثانية"
          actionLabel="إعادة المحاولة"
          onAction={load}
        />
      ) : list.length === 0 ? (
        <EmptyState icon="people-outline" {...empty} />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.row}
              activeOpacity={0.8}
              accessibilityRole="button"
              onPress={() => navigation.push('UserProfile', { userId: item.id })}
            >
              <PersonAvatar avatarUrl={item.avatarUrl} size={44} />
              <View style={styles.textWrap}>
                <PersonName userId={item.id} style={styles.name}>{item.name}</PersonName>
                <Text style={styles.username}>@{item.username}</Text>
              </View>
            </TouchableOpacity>
          )}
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
  list: { padding: spacing.lg },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  textWrap: { flex: 1 },
  name: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  username: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 1 },
});
