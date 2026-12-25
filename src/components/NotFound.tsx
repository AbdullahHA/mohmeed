import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, SafeAreaView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import BackButton from './BackButton';
import EmptyState from './EmptyState';
import { spacing, type ThemeColors } from '../theme/colors';
import { useAppState } from '../context/AppState';
import { useTheme } from '../context/ThemeContext';
import type { RootStackParamList } from '../navigation/types';

type Props = {
  icon?: React.ComponentProps<typeof EmptyState>['icon'];
  title: string;
  subtitle?: string;
  loading?: boolean;
  onRetry?: () => void;
};

/** A screen whose item isn't there. Always has a way out. */
export default function NotFound({ icon = 'search-outline', title, subtitle, loading, onRetry }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const leave = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs'));
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={leave} />
      </View>
      <View style={styles.center}>
        {loading ? (
          <ActivityIndicator color={colors.primaryInk} />
        ) : (
          <EmptyState
            icon={icon}
            title={title}
            subtitle={subtitle ?? 'يمكن انحذف أو تغيّر مكانه'}
            actionLabel={onRetry ? 'إعادة المحاولة' : 'رجوع'}
            onAction={onRetry ?? leave}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

/**
 * A trip the phone doesn't have yet. Someone may have just added this user to
 * it, so the list is loaded again before saying it isn't there.
 */
export function TripNotFound() {
  const { loadTrips } = useAppState();
  const [checking, setChecking] = useState(true);
  const check = () => {
    setChecking(true);
    loadTrips()
      .catch(() => {})
      .finally(() => setChecking(false));
  };
  useEffect(() => {
    check();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <NotFound
      title="ما لقينا الرحلة"
      subtitle="يمكن انحذفت، أو ما عدت عضو فيها، أو ما فيه اتصال بالإنترنت"
      loading={checking}
      onRetry={check}
    />
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: { flexDirection: 'row-reverse', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
    center: { flex: 1, justifyContent: 'center' },
  });
