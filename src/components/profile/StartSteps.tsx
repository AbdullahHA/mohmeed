import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import { RowDivider } from '../ListRow';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { saveForAccount } from '../../lib/accountData';
import { logEvent } from '../../lib/analytics';
import type { RootStackParamList } from '../../navigation/types';

type Props = { userId: string; hasCountries: boolean; hasTrip: boolean; hasPhoto: boolean; hasBio: boolean };

const stepsKey = (userId: string) => `yalla-nsafer:start-steps:${userId}`;
// Kept on the phone: shown to someone without a country yet, or put away.
// Someone who already has countries was never new here.
type Saved = 'started' | 'closed';

/** What someone new does first. It goes by itself once it's all done, or with the X. */
export default function StartSteps({ userId, hasCountries, hasTrip, hasPhoto, hasBio }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  // Undefined until the phone answers, so it doesn't flash and leave.
  const [saved, setSaved] = useState<Saved | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    setSaved(undefined);
    AsyncStorage.getItem(stepsKey(userId))
      .then((value) => active && setSaved(value as Saved | null))
      .catch(() => active && setSaved(null));
    return () => {
      active = false;
    };
  }, [userId]);

  const steps = [
    { key: 'account', done: true, title: 'سجّلت حسابك', note: 'تم', go: undefined },
    {
      key: 'countries',
      done: hasCountries,
      title: 'علّم الدول اللي زرتها',
      note: 'تختارها من صفحة وحدة، وتطلع لك بطاقة تشاركها',
      go: () => navigation.navigate('AddVisitedPlace'),
    },
    { key: 'trip', done: hasTrip, title: 'سوّ أول رحلة', note: 'وأرسل رابطها لربعك', go: () => navigation.navigate('CreateTrip') },
    {
      key: 'photo',
      done: hasPhoto && hasBio,
      title: hasPhoto ? 'اكتب نبذة عنك' : hasBio ? 'أضف صورتك' : 'أضف صورتك ونبذة عنك',
      note: 'عشان ربعك يعرفونك',
      go: () => navigation.navigate('EditProfile'),
    },
  ];

  const allDone = steps.every((s) => s.done);
  const keep = useCallback(
    (value: Saved) => {
      setSaved(value);
      saveForAccount(userId, stepsKey(userId), value).catch(() => {});
    },
    [userId]
  );
  useEffect(() => {
    if (saved === null && !hasCountries) keep('started');
    // Counted once, and only for someone the steps were shown to.
    if (saved === 'started' && allDone) {
      keep('closed');
      logEvent('start_steps_done');
    }
  }, [saved, hasCountries, allDone, keep]);

  if (saved !== 'started' || allDone) return null;

  return (
    <View>
      <View style={styles.header}>
        <Text style={styles.title}>ابدأ بهذي الثلاث</Text>
        <TouchableOpacity
          style={styles.close}
          hitSlop={8}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="إخفاء البطاقة"
          onPress={() => {
            keep('closed');
            logEvent('start_steps_closed');
          }}
        >
          <Ionicons name="close" size={iconSize.md} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
      <View style={styles.card}>
        {steps.map((step, i) => (
          <React.Fragment key={step.key}>
            {i > 0 ? <RowDivider full /> : null}
            <TouchableOpacity
              style={styles.row}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityState={{ disabled: step.done, checked: step.done }}
              disabled={step.done}
              onPress={() => {
                logEvent('start_step', { step: step.key });
                step.go?.();
              }}
            >
              <Ionicons
                name={step.done ? 'checkmark-circle' : 'ellipse-outline'}
                size={iconSize.lg}
                color={step.done ? colors.successDark : colors.primaryInk}
              />
              <View style={styles.text}>
                <Text style={[styles.label, step.done && { color: colors.textMuted }]}>{step.title}</Text>
                <Text style={styles.note}>{step.done ? 'تم' : step.note}</Text>
              </View>
              {step.done ? null : <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />}
            </TouchableOpacity>
          </React.Fragment>
        ))}
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  header: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.xs },
  title: { flex: 1, color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  close: { width: 36, height: 36, alignItems: 'flex-start', justifyContent: 'center' },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, overflow: 'hidden' },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 60,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  text: { flex: 1, gap: 2 },
  label: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  note: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
});
