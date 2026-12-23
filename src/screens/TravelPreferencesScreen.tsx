import React, { useMemo } from 'react';
import { SafeAreaView, View, StyleSheet } from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import ListRow, { RowDivider } from '../components/ListRow';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useAppState } from '../context/AppState';
import { INTEREST_TAGS } from '../data/destinations';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Row = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  onPress: () => void;
};

export default function TravelPreferencesScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { profile } = useAuth();
  const { favoriteDestinationIds } = useAppState();

  const rows: Row[] = [
    {
      icon: 'heart-outline',
      label: 'الاهتمامات',
      value: `${profile?.interests.length ?? 0} من ${INTEREST_TAGS.length}`,
      onPress: () => navigation.navigate('Interests'),
    },
    {
      icon: 'earth-outline',
      label: 'الوجهات المفضلة',
      value: `${favoriteDestinationIds.length}`,
      onPress: () => navigation.navigate('FavoriteDestinations'),
    },
  ];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>تفضيلات السفر</Text>
        <HeaderSpacer />
      </View>

      <View style={styles.body}>
        <View style={styles.card}>
          {rows.map((row, index) => (
            <React.Fragment key={row.label}>
              <ListRow icon={row.icon} label={row.label} value={row.value} onPress={row.onPress} />
              {index < rows.length - 1 ? <RowDivider /> : null}
            </React.Fragment>
          ))}
        </View>
        <Text style={styles.hint}>قريبًا: مطار بلد الإقامة، شركات الطيران، وسلاسل الفنادق المفضلة.</Text>
      </View>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { flex: 1, color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'center' },
  body: { padding: spacing.lg },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.card,
    overflow: 'hidden',
  },
  hint: { color: colors.textFaint, fontSize: fontSize.base, textAlign: 'right', lineHeight: 18, marginTop: spacing.lg },
});
