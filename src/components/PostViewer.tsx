import React from 'react';
import { Image, Modal, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from './Text';
import BackButton from './BackButton';
import { fontSize, spacing } from '../theme/colors';
import type { TravelPost } from '../types';

/** One travel post, full screen: the photo with its caption and date. */
export default function PostViewer({ post, onClose }: { post: TravelPost | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={!!post} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.page}>
        {post ? (
          <>
            <Image source={{ uri: post.imageUrl }} style={styles.image} resizeMode="contain" />
            <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.lg }]}>
              {post.caption ? <Text style={styles.caption}>{post.caption}</Text> : null}
              <Text style={styles.date}>
                {new Date(post.createdAt).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </Text>
            </View>
          </>
        ) : null}
        <BackButton icon="close" variant="overlay" style={[styles.close, { top: insets.top + spacing.md }]} onPress={onClose} />
      </View>
    </Modal>
  );
}

// Black in both themes, like any photo viewer.
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000' },
  image: { flex: 1, width: '100%' },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.xs },
  caption: { color: '#fff', fontSize: fontSize.subtitle, lineHeight: 24, textAlign: 'right' },
  date: { color: 'rgba(255,255,255,0.75)', fontSize: fontSize.small, textAlign: 'right' },
  close: { position: 'absolute', right: spacing.lg },
});
