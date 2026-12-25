import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Text from '../Text';
import BackButton from '../BackButton';
import DesertHero from '../DesertHero';
import EmptyState from '../EmptyState';
import ProfileIdentity from '../ProfileIdentity';
import PlanRows, { type Plan } from './PlanRows';
import { TOP_IMAGE_EDGES, useTopImage } from '../useTopImage';
import { fontSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import { storePendingProfileId } from '../../lib/pendingDeepLink';
import { supabase } from '../../lib/supabase';
import { toName } from '../../lib/toName';
import { findDestinationByName } from '../../lib/tripDestination';

type Guest = { id: string; first_name: string; avatar_url: string | null; trips: Plan[] };

/** Someone's page for a visitor without an account: a first name, a photo and
 * the trips they published. */
export default function GuestProfile({ userId }: { userId: string }) {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { exitGuestMode } = useAuth();
  const { allDestinations } = useContent();
  /** Null for someone who keeps their page to members. */
  const [person, setPerson] = useState<Guest | null | 'loading' | 'failed'>('loading');
  const known = person !== null && typeof person === 'object' ? person : null;
  const plan = known?.trips[0];
  const cover = plan ? (plan.cover_image_url ? { uri: plan.cover_image_url } : findDestinationByName(allDestinations, plan.destination)?.image) : null;
  const topImage = useTopImage(130, cover ? 'photo' : 'desert');

  const load = useCallback(async () => {
    setPerson('loading');
    const { data, error } = await supabase.rpc('guest_profile', { _username: userId });
    setPerson(error ? 'failed' : (data as Guest | null));
  }, [userId]);
  useEffect(() => {
    void load();
  }, [load]);

  const signUp = async () => {
    // Opens again by itself once they're signed in.
    await storePendingProfileId(userId).catch(() => {});
    exitGuestMode();
  };

  const name = known?.first_name;
  return (
    <SafeAreaView style={styles.container} edges={TOP_IMAGE_EDGES}>
      <ScrollView {...topImage.scrollProps} showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
        <DesertHero style={topImage.imageStyle} image={cover}>
          <BackButton variant="overlay" style={[styles.back, topImage.buttonsStyle]} onPress={() => navigation.goBack()} />
        </DesertHero>
        {person === 'loading' ? (
          <ActivityIndicator style={styles.loading} color={colors.primaryInk} />
        ) : person === 'failed' ? (
          <EmptyState
            icon="cloud-offline-outline"
            title="ما قدرنا نفتحه، تأكد من النت"
            subtitle=""
            actionLabel="حاول مرة ثانية"
            onAction={load}
          />
        ) : !known ? (
          <EmptyState
            icon="person-outline"
            title="سجّل عشان تشوف الملف"
            subtitle="هذا الملف يطلع للي عنده حساب بس، وبنفتحه لك أول ما تدخل."
            actionLabel="سجّل وكمّل"
            onAction={signUp}
          />
        ) : (
          <>
            <ProfileIdentity avatarUrl={known.avatar_url} name={known.first_name} bio="مسافر على يلا نسافر">
              <View style={styles.card}>
                <Text style={styles.title}>{plan ? `خطة ${toName(plan.destination)} من ${name}` : `شوف ملف ${name} كامل`}</Text>
                <Text style={styles.text}>{plan ? 'سجّل وانسخها لرحلتك' : 'سجّل وتشوف الصور والمدن، وتتابع الجديد'}</Text>
                <TouchableOpacity style={styles.signUp} activeOpacity={0.85} accessibilityRole="button" onPress={signUp}>
                  <Text style={styles.signUpText}>سجّل وكمّل</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.signIn} activeOpacity={0.7} accessibilityRole="button" onPress={signUp}>
                  <Text style={styles.signInText}>عندي حساب</Text>
                </TouchableOpacity>
              </View>
            </ProfileIdentity>
            <View style={styles.plans}>
              <PlanRows plans={known.trips} action="شوف" />
            </View>
          </>
        )}
      </ScrollView>
      {topImage.statusBar}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  body: { flexGrow: 1, paddingBottom: spacing.xxl },
  back: { position: 'absolute', top: spacing.md, right: spacing.lg },
  loading: { marginTop: spacing.xxl },
  card: {
    gap: spacing.xs,
    marginTop: spacing.lg,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.card,
  },
  title: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  text: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
  signUp: {
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.sm,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  signUpText: { color: colors.textOnPrimary, fontSize: fontSize.subtitle, fontWeight: '700' },
  signIn: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  signInText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  plans: { marginTop: spacing.lg },
});
