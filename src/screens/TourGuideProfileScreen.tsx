import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import BackButton from '../components/BackButton';
import DesertHero from '../components/DesertHero';
import EmptyState from '../components/EmptyState';
import ProfileIdentity from '../components/ProfileIdentity';
import { GuideOffer, GuideReviews } from '../components/TourGuideDetails';
import { TOP_IMAGE_EDGES, useTopImage } from '../components/useTopImage';
import { useTheme } from '../context/ThemeContext';
import { loadGuide, type TourGuideRow } from '../lib/tourGuides';
import { spacing, type ThemeColors } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';
import { UserProfile } from './UserProfileScreen';

/** Opens a guide's profile: the same page every traveler has. */
export default function TourGuideProfileScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { guideId } = useRoute<RouteProp<RootStackParamList, 'TourGuideProfile'>>().params;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const topImage = useTopImage(130, 'desert');
  /** Null when they no longer have a listing. */
  const [guide, setGuide] = useState<TourGuideRow | null | 'loading' | 'failed'>('loading');
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    let active = true;
    setGuide('loading');
    loadGuide(guideId)
      .then((row) => active && setGuide(row))
      .catch(() => active && setGuide('failed'));
    return () => {
      active = false;
    };
  }, [guideId, retryTick]);

  if (guide !== null && typeof guide === 'object' && guide.applicant_id) return <UserProfile userId={guide.applicant_id} />;

  if (guide === 'loading') {
    return (
      <SafeAreaView style={[styles.container, styles.center]}>
        <ActivityIndicator color={colors.primaryInk} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={TOP_IMAGE_EDGES}>
      <ScrollView {...topImage.scrollProps} showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
        <DesertHero style={topImage.imageStyle}>
          <BackButton variant="overlay" style={[styles.back, topImage.buttonsStyle]} onPress={() => navigation.goBack()} />
        </DesertHero>
        {guide === 'failed' ? (
          <EmptyState
            icon="cloud-offline-outline"
            title="ما قدرنا نفتحه، تأكد من النت"
            subtitle=""
            actionLabel="حاول مرة ثانية"
            onAction={() => setRetryTick((t) => t + 1)}
          />
        ) : guide ? (
          // A listing from the old web form, with no app account behind it.
          <>
            <ProfileIdentity avatarUrl={guide.photo_url} name={guide.full_name} isGuide bio={guide.bio}>
              <GuideOffer guide={guide} name={guide.full_name} />
            </ProfileIdentity>
            <GuideReviews guide={guide} />
          </>
        ) : (
          <EmptyState icon="person-outline" title="هذا المرشد ما عاد متاح" subtitle="شوف مرشدين غيره في نفس المدينة." />
        )}
      </ScrollView>
      {topImage.statusBar}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: 'center', justifyContent: 'center' },
  body: { flexGrow: 1, paddingBottom: spacing.xxl },
  back: { position: 'absolute', top: spacing.md, right: spacing.lg },
});
