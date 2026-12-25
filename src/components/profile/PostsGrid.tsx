import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import PostThumb from '../PostThumb';
import { radius, spacing } from '../../theme/colors';
import { useColumnWidth } from '../../lib/columns';
import type { TravelPost } from '../../types';

/** Someone's posts, three in a row. */
export default function PostsGrid({ posts, onOpen }: { posts: TravelPost[]; onOpen: (post: TravelPost) => void }) {
  const size = useColumnWidth(3, spacing.xs, spacing.lg);
  return (
    <View style={styles.grid}>
      {posts.map((post) => (
        <TouchableOpacity
          key={post.id}
          activeOpacity={0.85}
          accessibilityRole="imagebutton"
          accessibilityLabel={post.caption || 'منشور بدون كلام'}
          onPress={() => onOpen(post)}
        >
          <PostThumb uri={post.imageUrl} style={{ width: size, height: size, borderRadius: radius.md }} />
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.xs, paddingHorizontal: spacing.lg },
});
