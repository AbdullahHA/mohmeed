import React, { useMemo } from 'react';
import {
  View,
  Image,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '../components/Text';
import DangerButton from '../components/DangerButton';
import PlanDays from '../components/PlanDays';
import { PlanStartCard } from '../components/PlanStartSheet';
import BackButton from '../components/BackButton';
import { TOP_IMAGE_EDGES, useTopImage } from '../components/useTopImage';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { NEUTRAL_COVER } from '../lib/tripDestination';
import { useAppState } from '../context/AppState';
import { useContent } from '../context/ContentContext';
import type { RootStackParamList } from '../navigation/types';
import { countDays } from '../lib/tripDates';
import NotFound from '../components/NotFound';

type Route = RouteProp<RootStackParamList, 'TripTemplateDetail'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function TripTemplateDetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const topImage = useTopImage(220);
  const { tripTemplates, applyTripTemplate, removeTripTemplate } = useAppState();
  const { cityOf } = useContent();
  const template = tripTemplates.find((t) => t.id === route.params.templateId);

  if (!template) {
    return <NotFound title="ما لقينا القالب" />;
  }

  const destination = cityOf(template.destinationId);

  const handleUse = async (startDate: string | null) => {
    const trip = await applyTripTemplate(template.id, startDate);
    if (!trip) {
      Alert.alert('ما قدرنا ننشئ الرحلة', 'تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    navigation.replace('TripDetail', { tripId: trip.id });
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

          <PlanStartCard title={template.title} days={template.days} onStart={handleUse} />

          <Text style={styles.sectionTitle}>الخطة</Text>
          <PlanDays items={template.items.map((item) => ({ key: item.id, title: item.label, time: '', slot: item.slot ?? null, dayNumber: item.day, placeId: item.placeId }))} />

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
  body: { padding: spacing.lg, paddingBottom: spacing.xxl },
  title: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', textAlign: 'right' },
  team: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs, marginBottom: spacing.md },
  teamText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '600' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right', marginTop: spacing.xs, marginBottom: spacing.md },
  sectionTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right', marginTop: spacing.lg, marginBottom: spacing.sm },
});
