import React, { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import PersonAvatar from '../PersonAvatar';
import PostThumb from '../PostThumb';
import PostViewer from '../PostViewer';
import SectionHeader from '../SectionHeader';
import { PersonName } from '../TeamBadge';
import { fontSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useContent } from '../../context/ContentContext';
import type useFollowingFeed from '../../hooks/useFollowingFeed';
import { timeAgo } from '../../lib/arabicCount';
import type { FeedPost } from '../../types';
import type { RootStackParamList } from '../../navigation/types';

/** The newest photos from the people I follow. */
export default function HomeFeed({ feed }: { feed: ReturnType<typeof useFollowingFeed> }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { cityOf } = useContent();
  const [open, setOpen] = useState<FeedPost | null>(null);
  const { posts, failed, reload } = feed;

  const note = (text: string, action: string, onPress: () => void) => (
    <View style={styles.note}>
      <Text style={styles.noteText}>{text}</Text>
      <TouchableOpacity style={styles.noteAction} activeOpacity={0.7} accessibilityRole="button" onPress={onPress}>
        <Text style={styles.noteActionText}>{action}</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <>
      <SectionHeader title="من اللي تتابعهم" />
      {failed ? note('ما قدرنا نحمّلها', 'حاول مرة ثانية', () => void reload()) : null}
      {!posts && !failed ? <ActivityIndicator style={styles.loading} color={colors.primary} /> : null}
      {posts?.length === 0 && !failed
        ? note('ما نزلوا شي للحين. انشر أنت أول صورة', 'انشر صورة', () => navigation.navigate('AddTravelPost'))
        : null}
      {posts?.map((item) => {
        const { post, author } = item;
        const city = cityOf(post.destinationId);
        const when = [city && `في ${city.name}`, timeAgo(post.createdAt)].filter(Boolean).join('، ');
        return (
          <TouchableOpacity
            key={post.id}
            style={styles.card}
            activeOpacity={0.9}
            accessibilityRole="button"
            accessibilityLabel={`صورة ${author.name}، ${when}`}
            onPress={() => setOpen(item)}
          >
            <View style={styles.who}>
              <PersonAvatar avatarUrl={author.avatarUrl} name={author.name} size={32} />
              <View style={styles.names}>
                <PersonName userId={author.id} style={styles.name}>{author.name}</PersonName>
                <Text style={styles.when}>{when}</Text>
              </View>
            </View>
            <PostThumb uri={post.imageUrl} style={styles.photo} />
            {post.caption ? <Text style={styles.caption} numberOfLines={2}>{post.caption}</Text> : null}
          </TouchableOpacity>
        );
      })}
      <View style={styles.end} />
      <PostViewer
        post={open?.post ?? null}
        author={open?.author}
        onAuthorPress={() => {
          if (!open) return;
          setOpen(null);
          navigation.navigate('UserProfile', { userId: open.author.id });
        }}
        onClose={() => setOpen(null)}
      />
    </>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  loading: { minHeight: 80 },
  note: { marginHorizontal: spacing.lg, alignItems: 'flex-end' },
  noteText: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
  noteAction: { minHeight: 44, justifyContent: 'center' },
  noteActionText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  card: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  who: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm, padding: spacing.md },
  names: { flex: 1, alignItems: 'flex-end' },
  name: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  when: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
  photo: { width: '100%', height: 200, backgroundColor: colors.surfaceAlt },
  caption: { color: colors.text, fontSize: fontSize.body, textAlign: 'right', padding: spacing.md },
  end: { height: spacing.md },
});
