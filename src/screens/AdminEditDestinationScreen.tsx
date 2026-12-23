import React, { useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  Image,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Text from '../components/Text';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useContent } from '../context/ContentContext';
import { supabase } from '../lib/supabase';
import { pickAndUploadImage } from '../utils/adminImages';
import type { RootStackParamList } from '../navigation/types';

type Route = RouteProp<RootStackParamList, 'AdminEditDestination'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function AdminEditDestinationScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { destinations, refresh } = useContent();
  const destination = destinations.find((d) => d.id === route.params.destinationId);

  const [name, setName] = useState(destination?.name ?? '');
  const [country, setCountry] = useState(destination?.country ?? '');
  const [tagline, setTagline] = useState(destination?.tagline ?? '');
  const [whyVisit, setWhyVisit] = useState(destination?.whyVisit ?? '');
  const [image, setImage] = useState(destination?.image);
  const [newImageUrl, setNewImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!destination) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.notFound}>لم يتم العثور على الوجهة</Text>
      </SafeAreaView>
    );
  }

  const handlePickImage = async () => {
    setUploadingImage(true);
    try {
      const url = await pickAndUploadImage('destinations', destination.id);
      if (url) {
        setNewImageUrl(url);
        setImage({ uri: url });
      }
    } catch (e: any) {
      Alert.alert('فشل رفع الصورة', e?.message ?? 'حاول مرة ثانية');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    const payload: Record<string, unknown> = {
      name: name.trim(),
      country: country.trim(),
      tagline: tagline.trim(),
      why_visit: whyVisit.trim(),
    };
    if (newImageUrl) payload.image_url = newImageUrl;

    const { error } = await supabase.from('destinations').update(payload).eq('id', destination.id);
    setSaving(false);
    if (error) {
      Alert.alert('فشل الحفظ', error.message);
      return;
    }
    await refresh();
    navigation.goBack();
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} activeOpacity={0.8} accessibilityLabel="إغلاق" hitSlop={12}>
          <Ionicons name="close" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>تعديل الوجهة</Text>
        <View style={{ width: 22 }} />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <TouchableOpacity
          style={styles.imageWrap}
          activeOpacity={0.85}
          onPress={handlePickImage}
          disabled={uploadingImage}
        >
          {image ? <Image source={image} style={styles.image} /> : null}
          <View style={styles.imageOverlay}>
            {uploadingImage ? (
              <ActivityIndicator color={colors.textOnPrimary} />
            ) : (
              <>
                <Ionicons name="camera-outline" size={20} color={colors.textOnPrimary} />
                <Text style={styles.imageOverlayText}>تغيير الصورة</Text>
              </>
            )}
          </View>
        </TouchableOpacity>

        <Text style={styles.label}>الاسم</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} textAlign="right" />

        <Text style={styles.label}>الدولة</Text>
        <TextInput style={styles.input} value={country} onChangeText={setCountry} textAlign="right" />

        <Text style={styles.label}>الوصف القصير</Text>
        <TextInput style={styles.input} value={tagline} onChangeText={setTagline} textAlign="right" />

        <Text style={styles.label}>ليش تزورها</Text>
        <TextInput
          style={[styles.input, styles.multiline]}
          value={whyVisit}
          onChangeText={setWhyVisit}
          multiline
          textAlign="right"
        />

        <TouchableOpacity
          style={[styles.submitButton, saving && styles.submitDisabled]}
          activeOpacity={0.85}
          disabled={saving}
          onPress={handleSave}
        >
          {saving ? (
            <ActivityIndicator color={colors.textOnPrimary} />
          ) : (
            <Text style={styles.submitText}>حفظ التعديلات</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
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
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  notFound: { color: colors.textMuted, textAlign: 'center', marginTop: spacing.xxl },
  body: { padding: spacing.lg, paddingBottom: spacing.xxl },
  imageWrap: {
    height: 170,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surfaceAlt,
    marginBottom: spacing.md,
  },
  image: { width: '100%', height: '100%' },
  imageOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.overlay,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row-reverse',
    gap: spacing.xs,
  },
  imageOverlayText: { color: colors.textOnPrimary, fontSize: fontSize.base, fontWeight: '700' },
  label: {
    color: colors.textMuted,
    fontSize: fontSize.body,
    fontWeight: '600',
    textAlign: 'right',
    marginBottom: spacing.xs,
    marginTop: spacing.md,
  },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    color: colors.text,
    fontSize: fontSize.bodyLg,
    textAlign: 'right',
  },
  multiline: { minHeight: 80, textAlignVertical: 'top' },
  submitButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginTop: spacing.xl,
  },
  submitDisabled: { opacity: 0.5 },
  submitText: { color: colors.textOnPrimary, fontWeight: '700', fontSize: fontSize.bodyLg },
});
