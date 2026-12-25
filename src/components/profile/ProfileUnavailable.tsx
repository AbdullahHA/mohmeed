import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import EmptyState from '../EmptyState';
import DangerButton from '../DangerButton';
import { spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useSignOut } from '../../hooks/useSignOut';

/** Signed in, but the account's details didn't arrive. Not a guest: nobody is asked to sign up. */
export default function ProfileUnavailable() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { refreshProfile } = useAuth();
  const confirmSignOut = useSignOut();
  const [trying, setTrying] = useState(false);
  return (
    <View style={styles.wrap}>
      <EmptyState
        icon="cloud-offline-outline"
        title="ما قدرنا نحمّل حسابك"
        subtitle="حسابك موجود وبياناتك محفوظة. تأكد من اتصالك بالإنترنت وحاول مرة ثانية."
        actionLabel={trying ? 'جاري المحاولة...' : 'إعادة المحاولة'}
        onAction={async () => {
          if (trying) return;
          setTrying(true);
          await refreshProfile();
          setTrying(false);
        }}
      />
      <DangerButton label="تسجيل الخروج" icon="log-out-outline" compact onPress={confirmSignOut} />
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingBottom: 100, backgroundColor: colors.background },
});
