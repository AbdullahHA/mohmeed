import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton from '../components/BackButton';
import DesertHero from '../components/DesertHero';
import EmptyState from '../components/EmptyState';
import ProfileIdentity from '../components/ProfileIdentity';
import TourGuideDetails from '../components/TourGuideDetails';
import { TOP_IMAGE_EDGES, useTopImage } from '../components/useTopImage';
import { useTheme } from '../context/ThemeContext';
import { useGuideChat } from '../hooks/useGuideChat';
import { loadGuide, type TourGuideRow } from '../lib/tourGuides';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';
import { UserProfile } from './UserProfileScreen';

/** Opens a guide's profile: the same page every traveler has. */
export default function TourGuideProfileScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { guideId } = useRoute<RouteProp<RootStackParamList, 'TourGuideProfile'>>().params;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const topImage = useTopImage(130, 'desert');
  const { starting, openGuideChat } = useGuideChat();
  const [guide, setGuide] = useState<TourGuideRow | null>(null);
  const [failed, setFailed] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    let active = true;
    setFailed(false);
    loadGuide(guideId)
      .then((row) => {
        if (!active) return;
        if (row) setGuide(row);
        else setFailed(true);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [guideId, retryTick]);

  if (guide?.applicant_id) return <UserProfile userId={guide.applicant_id} />;

  if (!guide && !failed) {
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
        {guide ? (
          // A listing from the old web form, with no app account behind it.
          <>
            <ProfileIdentity avatarUrl={guide.photo_url} name={guide.full_name} isGuide>
              <TouchableOpacity
                style={styles.chat}
                activeOpacity={0.85}
                accessibilityRole="button"
                disabled={starting}
                onPress={() => openGuideChat(guide)}
              >
                {starting ? <ActivityIndicator color={colors.textOnPrimary} /> : <Text style={styles.chatText}>راسل المرشد</Text>}
              </TouchableOpacity>
            </ProfileIdentity>
            <TourGuideDetails guide={guide} />
          </>
        ) : (
          <EmptyState
            icon="cloud-offline-outline"
            title="ما قدرنا نحمّل ملف المرشد"
            subtitle="تأكد من اتصالك بالإنترنت وحاول مرة ثانية"
            actionLabel="إعادة المحاولة"
            onAction={() => setRetryTick((t) => t + 1)}
          />
        )}
      </ScrollView>
      {topImage.statusBar}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: 'center', justifyContent: 'center' },
  body: { paddingBottom: spacing.xxl },
  back: { position: 'absolute', top: spacing.md, right: spacing.lg },
  chat: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.md,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  chatText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
});
