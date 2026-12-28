import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Text from '../Text';
import { HeaderButton } from '../BackButton';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { chatPhotoLink, type ChatPhoto as Photo } from '../../lib/chatMedia';

type Props = { photo: Photo; onLongPress?: () => void };

/** A photo inside a message. Tapping it opens it on the whole screen. */
export default function ChatPhoto({ photo, onLongPress }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const { bucket, path } = photo;

  const load = useCallback(
    async (fresh = false) => {
      setFailed(false);
      setUrl(null);
      const link = await chatPhotoLink({ bucket, path }, fresh).catch(() => null);
      setUrl(link);
      setFailed(!link);
    },
    [bucket, path]
  );
  useEffect(() => {
    void load();
  }, [load]);

  if (failed) {
    return (
      <TouchableOpacity style={[styles.photo, styles.empty]} activeOpacity={0.8} accessibilityRole="button" onPress={() => load(true)} onLongPress={onLongPress}>
        <Ionicons name="refresh" size={iconSize.lg} color={colors.primaryInk} />
        <Text style={styles.failedText}>ما تحمّلت، اضغط للإعادة</Text>
      </TouchableOpacity>
    );
  }
  if (!url) {
    return (
      <View style={[styles.photo, styles.empty]}>
        <ActivityIndicator color={colors.primaryInk} />
      </View>
    );
  }
  return (
    <>
      <TouchableOpacity activeOpacity={0.9} accessibilityRole="imagebutton" accessibilityLabel="صورة، اضغط لفتحها" onPress={() => setOpen(true)} onLongPress={onLongPress}>
        <Image source={{ uri: url }} style={styles.photo} resizeMode="cover" onError={() => setFailed(true)} />
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.full} accessible={false} onPress={() => setOpen(false)}>
          <Image source={{ uri: url }} style={styles.fullPhoto} resizeMode="contain" />
          <HeaderButton icon="close" label="إغلاق الصورة" variant="overlay" size={iconSize.lg} style={[styles.close, { right: insets.right + spacing.lg }]} onPress={() => setOpen(false)} />
        </Pressable>
      </Modal>
    </>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  photo: { width: 200, height: 200, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  empty: { alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.md },
  failedText: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'center' },
  full: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center' },
  fullPhoto: { width: '100%', height: '80%' },
  close: { position: 'absolute', top: spacing.xxl + spacing.xl },
});
