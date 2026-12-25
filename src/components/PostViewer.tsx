import React from 'react';
import { Image, Modal, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from './Text';
import { PersonName } from './TeamBadge';
import BackButton, { HeaderButton } from './BackButton';
import { useContentReport } from '../hooks/useContentReport';
import { Alert } from '../lib/alert';
import { fontSize, spacing } from '../theme/colors';
import type { TravelPost } from '../types';

type Props = {
  post: TravelPost | null;
  /** Who posted it. Left out for the user's own posts. */
  author?: { id: string; name: string };
  onAuthorPress?: () => void;
  /** On your own posts. */
  onDelete?: (post: TravelPost) => void;
  onClose: () => void;
};

/** One travel post, full screen: the photo with its caption and date. */
export default function PostViewer({ post, author, onAuthorPress, onDelete, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const report = useContentReport();
  return (
    <Modal visible={!!post} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.page}>
        {post ? (
          <>
            <Image source={{ uri: post.imageUrl }} style={styles.image} resizeMode="contain" />
            <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.lg }]}>
              {author && onAuthorPress ? (
                <TouchableOpacity onPress={onAuthorPress} activeOpacity={0.8} hitSlop={8} accessibilityRole="button">
                  <PersonName userId={author.id} style={styles.author}>{author.name}</PersonName>
                </TouchableOpacity>
              ) : null}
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
        {post && author ? (
          <HeaderButton
            variant="overlay"
            icon="ellipsis-horizontal"
            label="إبلاغ أو حظر"
            style={[styles.options, { top: insets.top + spacing.md }]}
            onPress={() =>
              report.open({
                userId: author.id,
                name: author.name,
                label: 'المنشور',
                content: { kind: 'post', id: post.id, text: post.caption },
              })
            }
          />
        ) : null}
        {post && onDelete ? (
          <HeaderButton
            variant="overlay"
            icon="trash-outline"
            label="حذف المنشور"
            style={[styles.options, { top: insets.top + spacing.md }]}
            onPress={() =>
              Alert.alert('حذف المنشور؟', 'بتنحذف الصورة وكلامها من ملفك نهائيًا.', [
                { text: 'إلغاء', style: 'cancel' },
                { text: 'حذف', style: 'destructive', onPress: () => onDelete(post) },
              ])
            }
          />
        ) : null}
        {report.sheet}
      </View>
    </Modal>
  );
}

// Black in both themes, like any photo viewer.
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000' },
  image: { flex: 1, width: '100%' },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.xs },
  author: { color: '#fff', fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  caption: { color: '#fff', fontSize: fontSize.subtitle, lineHeight: 24, textAlign: 'right' },
  date: { color: 'rgba(255,255,255,0.75)', fontSize: fontSize.small, textAlign: 'right' },
  close: { position: 'absolute', right: spacing.lg },
  options: { position: 'absolute', left: spacing.lg },
});
