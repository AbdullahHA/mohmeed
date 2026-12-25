import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, SafeAreaView, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { useContent } from '../context/ContentContext';
import { useTheme } from '../context/ThemeContext';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import { Alert } from '../lib/alert';
import { supabase } from '../lib/supabase';
import { findDestinationByName } from '../lib/tripDestination';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';

const isWritten = (text: string) => text.trim().length >= 2;

export default function SuggestPlaceScreen() {
  const navigation = useNavigation();
  const { params } = useRoute<RouteProp<RootStackParamList, 'SuggestPlace'>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { destinations } = useContent();
  const [name, setName] = useState(params?.name ?? '');
  const [city, setCity] = useState(params?.city ?? '');
  const [why, setWhy] = useState('');
  const [sending, setSending] = useState(false);
  const markSaved = useUnsavedChanges(!!why.trim() || name !== (params?.name ?? ''));
  const ready = isWritten(name) && isWritten(city) && !sending;

  const send = async () => {
    if (!ready) return;
    setSending(true);
    const { error } = await supabase.from('place_suggestions').insert({
      name: name.trim(),
      city: city.trim(),
      destination_id: findDestinationByName(destinations, city)?.id ?? null,
      why: why.trim() || null,
    });
    setSending(false);
    if (error) {
      const isLimit = error.message.startsWith('وصلت الحد');
      Alert.alert('ما وصلنا اقتراحك', isLimit ? 'وصلنا منك اقتراحات كثيرة اليوم. كمّلها بكرة.' : 'تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    markSaved();
    navigation.goBack();
    Alert.alert('شكرًا، وصلنا اقتراحك', 'نراجعه أول، ولو ناسب بنضيفه في اكتشف.');
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>اقترح مكان</Text>
        <HeaderSpacer />
      </View>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
          <Text style={styles.intro}>نراجع كل اقتراح قبل ما ينضاف لاكتشف.</Text>

          <Text style={styles.label}>اسم المكان</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            maxLength={80}
            placeholder="مثل: مزرعة العم صالح"
            placeholderTextColor={colors.textFaint}
            accessibilityLabel="اسم المكان"
          />
          <Text style={styles.label}>المدينة</Text>
          <TextInput
            style={styles.input}
            value={city}
            onChangeText={setCity}
            maxLength={60}
            placeholder="مثل: العلا"
            placeholderTextColor={colors.textFaint}
            accessibilityLabel="المدينة"
          />
          <Text style={styles.label}>ليش يستاهل؟ (اختياري)</Text>
          <TextInput
            style={[styles.input, styles.why]}
            value={why}
            onChangeText={setWhy}
            maxLength={300}
            multiline
            placeholder="وش أحلى شي فيه؟"
            placeholderTextColor={colors.textFaint}
            accessibilityLabel="ليش يستاهل؟"
          />

          <TouchableOpacity
            style={[styles.send, !ready && styles.sendOff]}
            activeOpacity={0.85}
            accessibilityRole="button"
            disabled={!ready}
            onPress={send}
          >
            <Text style={styles.sendText}>{sending ? 'نرسله...' : 'أرسل الاقتراح'}</Text>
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
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  body: { padding: spacing.lg, paddingBottom: spacing.xxl },
  intro: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
  label: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right', marginTop: spacing.lg, marginBottom: spacing.sm },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    minHeight: 48,
    fontSize: fontSize.bodyLg,
    color: colors.text,
    textAlign: 'right',
  },
  why: { minHeight: 104, textAlignVertical: 'top' },
  send: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    marginTop: spacing.xl,
  },
  sendOff: { opacity: 0.5 },
  sendText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
});
