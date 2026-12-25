import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import IconTile from '../IconTile';
import { fontSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useAppState } from '../../context/AppState';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useRequireAccount } from '../../hooks/useRequireAccount';
import { Alert } from '../../lib/alert';
import { countOf, MEMBERS, timeAgo } from '../../lib/arabicCount';
import { storePendingCommunityId } from '../../lib/pendingDeepLink';
import { supabase } from '../../lib/supabase';
import type { RootStackParamList } from '../../navigation/types';
import type { Community } from '../../types';

/** A community to join, with how alive it is. */
export default function CommunitySuggestion({ community, showLast }: { community: Community; showLast?: boolean }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { session } = useAuth();
  const { joinCommunity } = useAppState();
  const { requireAccount } = useRequireAccount();
  const [lastAt, setLastAt] = useState<number | null>(null);
  const [joining, setJoining] = useState(false);
  const signedIn = !!session;

  useEffect(() => {
    // Guests aren't shown what's said inside.
    if (!signedIn || !showLast) return;
    let cancelled = false;
    supabase.rpc('community_preview', { _community_id: community.id }).then(({ data }) => {
      const sentAt = (data as { sent_at: string }[] | null)?.[0]?.sent_at;
      if (!cancelled && sentAt) setLastAt(new Date(sentAt).getTime());
    });
    return () => {
      cancelled = true;
    };
  }, [community.id, signedIn, showLast]);

  const open = () => navigation.navigate('CommunityChat', { communityId: community.id });
  const join = () =>
    requireAccount(
      'community',
      async () => {
        setJoining(true);
        const { error } = await joinCommunity(community.id);
        setJoining(false);
        if (error) Alert.alert('صار خطأ', error);
        else open();
      },
      () => storePendingCommunityId(community.id)
    );

  return (
    <View style={styles.row}>
      <TouchableOpacity style={styles.who} activeOpacity={0.7} accessibilityRole="button" onPress={open}>
        <IconTile emoji={community.emoji} color={community.color} size={48} />
        <View style={styles.text}>
          <Text style={styles.name} numberOfLines={1}>{community.name}</Text>
          <Text style={styles.about} numberOfLines={2}>
            {[countOf(community.memberCount, MEMBERS), lastAt ? `آخر رسالة ${timeAgo(lastAt)}` : community.tagline].join(' · ')}
          </Text>
        </View>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.join}
        activeOpacity={0.8}
        disabled={joining}
        accessibilityRole="button"
        accessibilityLabel={`انضم، ${community.name}`}
        onPress={join}
      >
        {joining ? <ActivityIndicator size="small" color={colors.primaryInk} /> : <Text style={styles.joinText}>انضم</Text>}
      </TouchableOpacity>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md, marginHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  who: { flex: 1, minHeight: 72, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  text: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  about: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
  join: { minWidth: 72, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.button, borderWidth: 1, borderColor: colors.primary },
  joinText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
});
