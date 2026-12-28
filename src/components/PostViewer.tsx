import React from 'react';
import { Image, Modal, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from './Text';
import { PersonName } from './TeamBadge';
import BackButton, { HeaderButton } from './BackButton';
import { useContentReport } from '../hooks/useContentReport';
import { useAskPerson } from '../hooks/useAskPerson';
import { useContent } from '../context/ContentContext';
import { Alert } from '../lib/alert';
import { fontSize, iconSize, radius, spacing } from '../theme/colors';
import type { TravelPost } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Props = {
  post: TravelPost | null;
  /** Who posted it. Left out for the user's own posts. With a username they can be asked about it. */
  author?: { id: string; name: string; username?: string };
  onAuthorPress?: () => void;
  /** On your own posts. */
  onDelete?: (post: TravelPost) => void;
  onClose: () => void;
};

/** One travel post, full screen: the photo with its caption, city and date. */
export default function PostViewer({ post, ...rest }: Props) {
  return (
    <Modal visible={!!post} animationType="fade" onRequestClose={rest.onClose} statusBarTranslucent>
      {post ? <Post post={post} {...rest} /> : <View style={styles.page} />}
    </Modal>
  );
}

function Post({ post, author, onAuthorPress, onDelete, onClose }: Props & { post: TravelPost }) {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { cityOf } = useContent();
  const ask = useAskPerson();
  const report = useContentReport();
  const city = cityOf(post.destinationId);
  return (
    <View style={styles.page}>
      <Image source={{ uri: post.imageUrl }} style={styles.image} resizeMode="contain" />
      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.lg, paddingLeft: insets.left + spacing.lg, paddingRight: insets.right + spacing.lg }]}>
        {author && onAuthorPress ? (
          <TouchableOpacity onPress={onAuthorPress} activeOpacity={0.8} hitSlop={8} accessibilityRole="button">
            <PersonName userId={author.id} style={styles.author}>{author.name}</PersonName>
          </TouchableOpacity>
        ) : null}
        {post.caption ? <Text style={styles.caption}>{post.caption}</Text> : null}
        {city ? (
          <TouchableOpacity
            style={styles.city}
            activeOpacity={0.8}
            accessibilityRole="button"
            onPress={() => {
              onClose();
              navigation.navigate('DestinationDetail', { destinationId: city.id });
            }}
          >
            <Ionicons name="location-outline" size={iconSize.sm} color="#fff" />
            <Text style={styles.cityName}>{city.name}</Text>
            <Ionicons name="chevron-back" size={iconSize.xs} color="#fff" />
          </TouchableOpacity>
        ) : null}
        <Text style={styles.date}>
          {new Date(post.createdAt).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
        </Text>
        {author?.username ? (
          <TouchableOpacity
            style={styles.ask}
            activeOpacity={0.8}
            accessibilityRole="button"
            onPress={() => {
              onClose();
              ask({ ...author, username: author.username! }, city ? `شفت صورتك في ${city.name}، ` : 'شفت صورتك، ');
            }}
          >
            <Ionicons name="chatbubble-ellipses-outline" size={iconSize.sm} color="#fff" />
            <Text style={styles.askText}>اسأل {author.name} عنها</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <BackButton icon="close" variant="overlay" style={[styles.close, { top: insets.top + spacing.md, right: insets.right + spacing.lg }]} onPress={onClose} />
      {author ? (
        <HeaderButton
          variant="overlay"
          icon="ellipsis-horizontal"
          label="إبلاغ أو حظر"
          style={[styles.options, { top: insets.top + spacing.md, left: insets.left + spacing.lg }]}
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
      {onDelete ? (
        <HeaderButton
          variant="overlay"
          icon="trash-outline"
          label="حذف صورتي"
          style={[styles.options, { top: insets.top + spacing.md, left: insets.left + spacing.lg }]}
          onPress={() =>
            Alert.alert('حذف صورتك؟', 'بتنحذف الصورة وكلامها نهائيًا.', [
              { text: 'إلغاء', style: 'cancel' },
              { text: 'حذف', style: 'destructive', onPress: () => onDelete(post) },
            ])
          }
        />
      ) : null}
      {report.sheet}
    </View>
  );
}

// Black in both themes, like any photo viewer.
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000' },
  image: { flex: 1, width: '100%' },
  footer: { paddingTop: spacing.md, gap: spacing.xs },
  author: { color: '#fff', fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  caption: { color: '#fff', fontSize: fontSize.subtitle, lineHeight: 24, textAlign: 'right' },
  date: { color: 'rgba(255,255,255,0.75)', fontSize: fontSize.small, textAlign: 'right' },
  city: { flexDirection: 'row-reverse', alignItems: 'center', alignSelf: 'flex-end', gap: spacing.xs, minHeight: 44 },
  cityName: { color: '#fff', fontSize: fontSize.body, fontWeight: '600' },
  ask: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 48,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.button,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  askText: { flexShrink: 1, color: '#fff', fontSize: fontSize.body, fontWeight: '700', textAlign: 'center' },
  close: { position: 'absolute' },
  options: { position: 'absolute' },
});
