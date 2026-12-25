import React, { useMemo, useState } from 'react';
import {
  View,
  Image,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '../components/Text';
import DangerButton from '../components/DangerButton';
import BackButton from '../components/BackButton';
import { TOP_IMAGE_EDGES, useTopImage } from '../components/useTopImage';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { NEUTRAL_COVER } from '../lib/tripDestination';
import { useAppState } from '../context/AppState';
import { useContent } from '../context/ContentContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { BUDGET_CATEGORY_LABELS } from '../types';
import type { RootStackParamList } from '../navigation/types';
import { countDays } from '../lib/tripDates';
import NotFound from '../components/NotFound';

type Route = RouteProp<RootStackParamList, 'TripTemplateDetail'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

const CATEGORY_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  hotels: 'bed-outline',
  food: 'restaurant-outline',
  transport: 'car-outline',
  activities: 'sparkles-outline',
  other: 'ellipsis-horizontal-circle-outline',
};

export default function TripTemplateDetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const topImage = useTopImage(220);
  const { tripTemplates, applyTripTemplate, removeTripTemplate } = useAppState();
  const { cityOf } = useContent();
  const { requireAccount } = useRequireAccount();
  const [copying, setCopying] = useState(false);
  const template = tripTemplates.find((t) => t.id === route.params.templateId);

  if (!template) {
    return <NotFound title="ما لقينا القالب" />;
  }

  const destination = cityOf(template.destinationId);

  const handleUse = () => {
    requireAccount('trip', async () => {
      if (copying) return;
      setCopying(true);
      const trip = await applyTripTemplate(template.id);
      setCopying(false);
      if (!trip) {
        Alert.alert('تعذّر إنشاء الرحلة', 'حاول مرة ثانية.');
        return;
      }
      navigation.replace('TripDetail', { tripId: trip.id });
    });
  };

  const handleDelete = () => {
    Alert.alert('حذف القالب؟', `«${template.title}» محفوظ على جوالك بس، وما نقدر نرجّعه بعد الحذف.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف',
        style: 'destructive',
        onPress: () => {
          navigation.goBack();
          removeTripTemplate(template.id);
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.container} edges={TOP_IMAGE_EDGES}>
      <ScrollView {...topImage.scrollProps} showsVerticalScrollIndicator={false}>
        <View style={[styles.imageWrap, topImage.imageStyle]}>
          <Image source={destination?.image ?? NEUTRAL_COVER} style={styles.image} />
          <BackButton variant="overlay" style={[styles.backButton, topImage.buttonsStyle]} onPress={() => navigation.goBack()} />
        </View>

        <View style={styles.body}>
          <Text style={styles.title}>{template.title}</Text>
          <Text style={styles.subtitle}>
            {[destination?.name, countDays(template.days)].filter(Boolean).join('، ')}
          </Text>
          {template.isMine ? null : (
            <View style={styles.team}>
              <Ionicons name="shield-checkmark" size={iconSize.xs} color={colors.primaryInk} />
              <Text style={styles.teamText}>{template.authorName}</Text>
            </View>
          )}

          <Text style={styles.sectionTitle}>محتوى الخطة</Text>
          <View style={styles.itemsCard}>
            {template.items.map((item) => (
              <View key={item.id} style={styles.itemRow}>
                <Ionicons name={CATEGORY_ICONS[item.category]} size={iconSize.sm} color={colors.primaryInk} />
                <Text style={styles.itemText}>{item.label}</Text>
                <Text style={styles.itemCategory}>{BUDGET_CATEGORY_LABELS[item.category]}</Text>
              </View>
            ))}
          </View>

          <TouchableOpacity style={[styles.useButton, copying && { opacity: 0.6 }]} activeOpacity={0.85} disabled={copying} onPress={handleUse}>
            <Ionicons name="add-circle-outline" size={iconSize.sm} color={colors.textOnPrimary} />
            <Text style={styles.useButtonText}>استخدم القالب لرحلتي</Text>
          </TouchableOpacity>

          {template.isMine ? (
            <DangerButton label="حذف القالب" icon="trash-outline" style={{ marginTop: spacing.md }} onPress={handleDelete} />
          ) : null}
        </View>
      </ScrollView>
      {topImage.statusBar}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  imageWrap: { width: '100%' },
  image: { width: '100%', height: '100%' },
  backButton: { position: 'absolute', top: spacing.xl, right: spacing.lg },
  body: { padding: spacing.xl },
  title: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', textAlign: 'right' },
  team: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs, marginTop: spacing.xs, marginBottom: spacing.lg },
  teamText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '600' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right', marginTop: 4 },
  sectionTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right', marginBottom: spacing.sm },
  itemsCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
    marginBottom: spacing.xl,
  },
  itemRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  itemText: { color: colors.text, fontSize: fontSize.body, textAlign: 'right', flex: 1 },
  itemCategory: { color: colors.textFaint, fontSize: fontSize.small },
  useButton: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
  },
  useButtonText: { color: colors.textOnPrimary, fontWeight: '700', fontSize: fontSize.bodyLg },
});
