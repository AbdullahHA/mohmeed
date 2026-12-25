import React, { useMemo } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import OfflineBar from '../components/OfflineBar';
import BackButton, { HeaderButton } from '../components/BackButton';
import SavedItems from '../components/SavedItems';
import { fontSize, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import type { RootStackParamList } from '../navigation/types';

export default function SavedPlacesScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>محفوظاتي</Text>
        <HeaderButton icon="add" label="أضف مدينة" onPress={() => navigation.navigate('FavoriteDestinations')} />
      </View>
      <OfflineBar />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
        <SavedItems />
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
  list: { padding: spacing.lg, paddingBottom: spacing.xxl },
});
