import React, { useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import FormFooter from '../components/FormFooter';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import { pickAndUploadTravelPostImage } from '../lib/travelPosts';
import RtlScrollRow from '../components/RtlScrollRow';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'AddTravelPost'>;

export default function AddTravelPostScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { profile } = useAuth();
  const { addTravelPost } = useAppState();
  const { destinations } = useContent();
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState(route.params?.caption ?? '');
  const [destinationId, setDestinationId] = useState<string | null>(route.params?.destinationId ?? null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handlePickImage = async () => {
    if (!profile) return;
    setUploading(true);
    try {
      const url = await pickAndUploadTravelPostImage(profile.id);
      if (url) setImageUrl(url);
    } catch {
      Alert.alert('ما قدرنا نرفع الصورة', 'حاول مرة ثانية');
    } finally {
      setUploading(false);
    }
  };

  const saved = useUnsavedChanges(
    Boolean(imageUrl || uploading || caption.trim() !== (route.params?.caption ?? '').trim()),
    'الصورة والكلام اللي كتبته ما انتشر، ولو طلعت بيروح.'
  );

  const handleSubmit = async () => {
    if (!imageUrl || submitting || uploading) return;
    setSubmitting(true);
    const { error } = await addTravelPost(imageUrl, caption, destinationId);
    setSubmitting(false);
    if (error) {
      Alert.alert('ما انتشرت', error);
      return;
    }
    saved();
    navigation.goBack();
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>انشر صورة</Text>
        <HeaderSpacer />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <TouchableOpacity
          style={styles.imagePicker}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={imageUrl ? 'غيّر الصورة' : 'اختر صورة من رحلاتك'}
          onPress={handlePickImage}
          disabled={uploading}
        >
          {uploading ? (
            <ActivityIndicator color={colors.primaryInk} />
          ) : imageUrl ? (
            <Image source={{ uri: imageUrl }} style={styles.imagePreview} />
          ) : (
            <>
              <Ionicons name="image-outline" size={iconSize.xl} color={colors.textFaint} />
              <Text style={styles.imagePickerText}>اختر صورة من رحلاتك</Text>
            </>
          )}
        </TouchableOpacity>

        <Text style={styles.label}>وش تبي تحكي عنها؟ (اختياري)</Text>
        <TextInput
          style={styles.captionInput}
          placeholder="اكتب كلمتين عن الصورة..."
          placeholderTextColor={colors.textFaint}
          value={caption}
          onChangeText={setCaption}
          maxLength={2000}
          multiline
          textAlign="right"
        />

        <Text style={styles.label}>عن أي مدينة؟ (اختياري)</Text>
        <RtlScrollRow contentContainerStyle={styles.destRow}>
          <TouchableOpacity
            style={[styles.destChip, destinationId === null && styles.destChipActive]}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityState={{ selected: destinationId === null }}
            onPress={() => setDestinationId(null)}
          >
            <Text style={[styles.destChipText, destinationId === null && styles.destChipTextActive]}>بدون</Text>
          </TouchableOpacity>
          {destinations.map((d) => (
            <TouchableOpacity
              key={d.id}
              style={[styles.destChip, destinationId === d.id && styles.destChipActive]}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityState={{ selected: destinationId === d.id }}
              onPress={() => setDestinationId(d.id)}
            >
              <Text style={[styles.destChipText, destinationId === d.id && styles.destChipTextActive]}>
                {d.name}
              </Text>
            </TouchableOpacity>
          ))}
        </RtlScrollRow>
      </ScrollView>

      <FormFooter label="نشر" hint="يشوفها كل اللي بالتطبيق" loading={submitting} disabled={!imageUrl || uploading} onPress={handleSubmit} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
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
  body: { padding: spacing.lg },
  imagePicker: {
    height: 220,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    overflow: 'hidden',
  },
  imagePreview: { width: '100%', height: '100%' },
  imagePickerText: { color: colors.textFaint, fontSize: fontSize.body },
  label: {
    color: colors.textMuted,
    fontSize: fontSize.body,
    fontWeight: '600',
    textAlign: 'right',
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  captionInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    color: colors.text,
    fontSize: fontSize.bodyLg,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  destRow: { flexDirection: 'row-reverse', gap: spacing.sm, paddingVertical: 2 },
  destChip: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.button,
    paddingHorizontal: spacing.lg,
    minHeight: 44,
    justifyContent: 'center',
  },
  destChipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  destChipText: { color: colors.text, fontSize: fontSize.base, fontWeight: '600' },
  destChipTextActive: { color: colors.primaryInk },
});
