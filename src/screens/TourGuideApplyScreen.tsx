import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Text from '../components/Text';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import FilterChip from '../components/FilterChip';
import { supabase } from '../lib/supabase';
import { maybeRequestPushPermission } from '../lib/pushNotifications';
import {
  isValidPhone,
  loadMyGuideApplication,
  normalizePhone,
  type GuideStatus,
} from '../lib/tourGuides';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const LANGUAGES = ['العربية', 'الإنجليزية', 'الفرنسية', 'الإسبانية', 'الألمانية', 'الصينية', 'الأوردو', 'التركية'];
const SPECIALTIES = ['تاريخ وتراث', 'طبيعة ومغامرات', 'جولات مدينة', 'مطاعم وقهوة', 'تصوير', 'عوائل', 'غوص وبحر', 'صحراء وتخييم'];

const STATUS_CARD: Record<GuideStatus, { icon: keyof typeof Ionicons.glyphMap; title: string; text: string }> = {
  pending: {
    icon: 'time-outline',
    title: 'طلبك قيد المراجعة',
    text: 'بيوصلك إشعار داخل التطبيق أول ما نراجعه. تقدر تعدّل بياناتك من تحت.',
  },
  rejected: {
    icon: 'refresh-outline',
    title: 'طلبك السابق ما انقبل',
    text: 'عدّل بياناتك وقدّم مرة ثانية.',
  },
  approved: {
    icon: 'checkmark-circle-outline',
    title: 'أنت مرشد سياحي معتمد',
    text: 'ملفك ظاهر في دليل المرشدين، والمسافرين يقدرون يراسلونك.',
  },
  suspended: {
    icon: 'pause-circle-outline',
    title: 'حسابك كمرشد موقوف حاليًا',
    text: 'تواصل مع الدعم من الإعدادات إذا عندك استفسار.',
  },
};

export default function TourGuideApplyScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { session, profile } = useAuth();
  const { destinations } = useContent();
  const userId = session?.user.id;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [status, setStatus] = useState<GuideStatus | null>(null);
  const [guideId, setGuideId] = useState<string | null>(null);
  const [fullName, setFullName] = useState(profile?.name ?? '');
  const [phone, setPhone] = useState('');
  const [license, setLicense] = useState('');
  const [destinationId, setDestinationId] = useState<string | null>(null);
  const [languages, setLanguages] = useState<string[]>(['العربية']);
  const [specialties, setSpecialties] = useState<string[]>([]);
  const [bio, setBio] = useState('');
  const [price, setPrice] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    setLoading(true);
    setLoadError(false);
    loadMyGuideApplication(userId)
      .then((application) => {
        if (!active) return;
        if (application) {
          setStatus(application.status);
          setGuideId(application.id);
          setFullName(application.full_name);
          setPhone(application.contact?.phone ?? '');
          setLicense(application.contact?.license_number ?? '');
          setDestinationId(application.destination_id);
          setLanguages(application.languages);
          setSpecialties(application.specialties);
          setBio(application.bio);
          setPrice(application.price_label);
        }
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoadError(true);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userId, retryTick]);

  const inSaudi = destinations.find((d) => d.id === destinationId)?.country === 'السعودية';

  const toggle = (list: string[], value: string) =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

  const submit = async () => {
    const cleanPhone = normalizePhone(phone);
    if (fullName.trim().length < 3) return setError('اكتب اسمك الكامل');
    if (!isValidPhone(cleanPhone)) return setError('اكتب رقم جوال صحيح، مثل 05xxxxxxxx');
    if (!destinationId) return setError('اختر الوجهة اللي ترشد فيها');
    if (inSaudi && !license.trim()) return setError('اكتب رقم رخصة الإرشاد السياحي من وزارة السياحة');
    if (languages.length === 0) return setError('اختر لغة وحدة على الأقل');
    setSaving(true);
    setError(null);
    const { error: submitError } = await supabase.rpc('submit_tour_guide_application', {
      _full_name: fullName.trim(),
      _phone: cleanPhone,
      _license_number: license.trim(),
      _destination_id: destinationId,
      _bio: bio.trim(),
      _languages: languages,
      _specialties: specialties,
      _price_label: price.trim(),
    });
    setSaving(false);
    if (submitError) {
      setError('تعذّر إرسال الطلب. تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    if (userId) maybeRequestPushPermission(userId, 'وصلنا طلبك. فعّل الإشعارات عشان يوصلك قرارنا ورسائل المسافرين.');
    setRetryTick((t) => t + 1);
  };

  const card = status ? STATUS_CARD[status] : null;
  const canEdit = status === null || status === 'pending' || status === 'rejected';

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} activeOpacity={0.8} accessibilityLabel="رجوع" hitSlop={12}>
          <Ionicons name="arrow-forward" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>التسجيل كمرشد سياحي</Text>
        <View style={{ width: 20 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : loadError ? (
        <View style={styles.center}>
          <Text style={styles.hint}>تعذّر تحميل طلبك. تأكد من الاتصال وحاول مرة ثانية.</Text>
          <TouchableOpacity style={styles.primaryButton} activeOpacity={0.85} onPress={() => setRetryTick((t) => t + 1)}>
            <Text style={styles.primaryButtonText}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.body}
          >
            {card ? (
              <View style={styles.statusCard}>
                <Ionicons name={card.icon} size={24} color={colors.primary} />
                <View style={styles.flex}>
                  <Text style={styles.statusTitle}>{card.title}</Text>
                  <Text style={styles.statusText}>{card.text}</Text>
                </View>
              </View>
            ) : (
              <Text style={styles.hint}>
                عبّي بياناتك وفريقنا يراجعها. إذا انقبلت، يظهر حسابك في دليل المرشدين ويقدر أي مسافر يراسلك من التطبيق.
              </Text>
            )}

            {status === 'approved' && guideId ? (
              <>
                <TouchableOpacity
                  style={styles.primaryButton}
                  activeOpacity={0.85}
                  onPress={() => navigation.navigate('TourGuideInbox')}
                >
                  <Text style={styles.primaryButtonText}>رسائل المسافرين</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.secondaryButton}
                  activeOpacity={0.85}
                  onPress={() => navigation.navigate('TourGuideProfile', { guideId })}
                >
                  <Text style={styles.secondaryButtonText}>شوف ملفك كمرشد</Text>
                </TouchableOpacity>
              </>
            ) : null}

            {canEdit ? (
              <>
                <Text style={styles.label}>الاسم الكامل</Text>
                <TextInput
                  style={styles.input}
                  value={fullName}
                  onChangeText={setFullName}
                  maxLength={80}
                  placeholder="الاسم اللي يظهر للمسافرين"
                  placeholderTextColor={colors.textFaint}
                />

                <Text style={styles.label}>رقم الجوال</Text>
                <TextInput
                  style={styles.input}
                  value={phone}
                  onChangeText={setPhone}
                  keyboardType="phone-pad"
                  maxLength={20}
                  placeholder="05xxxxxxxx"
                  placeholderTextColor={colors.textFaint}
                />
                <Text style={styles.fieldNote}>يشوفه فريق يلا نسافر فقط، وما يظهر للمسافرين.</Text>

                <Text style={styles.label}>الوجهة اللي ترشد فيها</Text>
                <View style={styles.chips}>
                  {destinations.map((d) => (
                    <FilterChip
                      key={d.id}
                      label={d.name}
                      active={destinationId === d.id}
                      onPress={() => setDestinationId(d.id)}
                    />
                  ))}
                </View>

                <Text style={styles.label}>{inSaudi ? 'رقم رخصة الإرشاد السياحي' : 'رقم رخصة الإرشاد (إذا عندك)'}</Text>
                <TextInput
                  style={styles.input}
                  value={license}
                  onChangeText={setLicense}
                  maxLength={40}
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="من وزارة السياحة"
                  placeholderTextColor={colors.textFaint}
                />
                <Text style={styles.fieldNote}>
                  {inSaudi
                    ? 'الإرشاد السياحي بالسعودية يحتاج رخصة. نتأكد منها قبل القبول، وما تظهر للمسافرين.'
                    : 'تساعدنا نقبل طلبك أسرع، وما تظهر للمسافرين.'}
                </Text>

                <Text style={styles.label}>اللغات</Text>
                <View style={styles.chips}>
                  {LANGUAGES.map((l) => (
                    <FilterChip
                      key={l}
                      label={l}
                      active={languages.includes(l)}
                      onPress={() => setLanguages((prev) => toggle(prev, l))}
                    />
                  ))}
                </View>

                <Text style={styles.label}>التخصص (اختياري)</Text>
                <View style={styles.chips}>
                  {SPECIALTIES.map((s) => (
                    <FilterChip
                      key={s}
                      label={s}
                      active={specialties.includes(s)}
                      onPress={() => setSpecialties((prev) => toggle(prev, s))}
                    />
                  ))}
                </View>

                <Text style={styles.label}>نبذة عنك (اختياري)</Text>
                <TextInput
                  style={[styles.input, styles.textarea]}
                  value={bio}
                  onChangeText={setBio}
                  multiline
                  maxLength={1000}
                  placeholder="خبرتك وكيف تكون جولاتك"
                  placeholderTextColor={colors.textFaint}
                />

                <Text style={styles.label}>السعر التقريبي (اختياري)</Text>
                <TextInput
                  style={styles.input}
                  value={price}
                  onChangeText={setPrice}
                  maxLength={80}
                  placeholder="مثال: 300 ريال لليوم"
                  placeholderTextColor={colors.textFaint}
                />

                {error ? <Text style={styles.error}>{error}</Text> : null}

                <TouchableOpacity
                  style={[styles.primaryButton, saving && styles.disabled]}
                  activeOpacity={0.85}
                  disabled={saving}
                  onPress={submit}
                >
                  {saving ? (
                    <ActivityIndicator color={colors.textOnPrimary} />
                  ) : (
                    <Text style={styles.primaryButtonText}>
                      {status === 'pending' ? 'حفظ التعديل' : 'إرسال الطلب'}
                    </Text>
                  )}
                </TouchableOpacity>
              </>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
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
    body: { padding: spacing.lg, paddingBottom: spacing.xxl * 2 },
    hint: { color: colors.textMuted, fontSize: fontSize.bodyLg, lineHeight: 22, textAlign: 'right' },
    statusCard: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: spacing.md,
      backgroundColor: colors.primarySoft,
      borderRadius: radius.lg,
      padding: spacing.lg,
    },
    statusTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
    statusText: { color: colors.textMuted, fontSize: fontSize.body, lineHeight: 20, textAlign: 'right', marginTop: spacing.xxs },
    label: {
      color: colors.text,
      fontSize: fontSize.bodyLg,
      fontWeight: '700',
      textAlign: 'right',
      marginTop: spacing.section,
      marginBottom: spacing.sm,
    },
    fieldNote: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: spacing.xs },
    chips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
    input: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      fontSize: fontSize.bodyLg,
      color: colors.text,
      textAlign: 'right',
    },
    textarea: { height: 110, textAlignVertical: 'top' },
    error: { color: colors.red, fontSize: fontSize.body, textAlign: 'right', marginTop: spacing.md },
    primaryButton: {
      backgroundColor: colors.primary,
      borderRadius: radius.pill,
      minHeight: 50,
      paddingHorizontal: spacing.xl,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: spacing.section,
    },
    primaryButtonText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
    secondaryButton: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.pill,
      minHeight: 50,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: spacing.sm,
    },
    secondaryButtonText: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700' },
    disabled: { opacity: 0.6 },
  });
