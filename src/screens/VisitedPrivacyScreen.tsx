import React, { useMemo, useState } from 'react';
import { ActivityIndicator, SafeAreaView, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { RowDivider, ROW_MIN_HEIGHT } from '../components/ListRow';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAuth, type VisitedVisibility } from '../context/AuthContext';
import { Alert } from '../lib/alert';
import { VISIT_CHOICES } from '../lib/visitPrivacy';

/** Who sees the cities I've been to. One tap saves it. */
export default function VisitedPrivacyScreen() {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { profile, updateProfile } = useAuth();
  const [saving, setSaving] = useState<VisitedVisibility | null>(null);
  const current = profile?.visitedVisibility ?? 'friends';

  const choose = async (value: VisitedVisibility) => {
    if (saving || value === current) return;
    setSaving(value);
    const { error } = await updateProfile({ visited_visibility: value });
    setSaving(null);
    if (error) Alert.alert('ما انحفظ اختيارك', 'تأكد من الاتصال وحاول مرة ثانية');
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>الخصوصية</Text>
        <HeaderSpacer />
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.question}>مين يشوف المدن اللي زرتها؟</Text>
        <View style={styles.card} accessibilityRole="radiogroup">
          {VISIT_CHOICES.map((choice, i) => (
            <React.Fragment key={choice.value}>
              {i > 0 ? <RowDivider /> : null}
              <TouchableOpacity
                style={styles.row}
                activeOpacity={0.7}
                accessibilityRole="radio"
                accessibilityState={{ checked: choice.value === current }}
                onPress={() => choose(choice.value)}
              >
                <Ionicons name={choice.icon} size={iconSize.lg} color={colors.text} />
                <Text style={styles.label}>{choice.label}</Text>
                {saving === choice.value ? (
                  <ActivityIndicator color={colors.primaryInk} />
                ) : (
                  <Ionicons
                    name={choice.value === current ? 'checkmark-circle' : 'ellipse-outline'}
                    size={iconSize.lg}
                    color={choice.value === current ? colors.primaryInk : colors.textFaint}
                  />
                )}
              </TouchableOpacity>
            </React.Fragment>
          ))}
        </View>
        <Text style={styles.hint}>يشمل كل الأختام في جوازك، القديمة والجديدة. واللي ما يقدر يشوفها يلقى مكانها قفل.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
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
  body: { padding: spacing.lg, gap: spacing.md },
  question: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'right' },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, overflow: 'hidden' },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.lg,
    minHeight: ROW_MIN_HEIGHT,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  label: { flex: 1, color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  hint: { color: colors.textMuted, fontSize: fontSize.body, lineHeight: 22, textAlign: 'right' },
});
