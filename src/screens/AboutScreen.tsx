import React, { useMemo } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  Image,
} from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import ListRow, { RowDivider } from '../components/ListRow';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import appConfig from '../../app.json';

export default function AboutScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>من نحن والشروط</Text>
        <HeaderSpacer />
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.iconWrap}>
          <Image source={require('../../assets/icon.png')} style={styles.icon} />
        </View>
        <Text style={styles.appName}>{appConfig.expo.name}</Text>
        <Text style={styles.version}>الإصدار {appConfig.expo.version}</Text>

        <Text style={styles.paragraph}>
          "يلا نسافر" رفيقك لتخطيط رحلاتك داخل المملكة وخارجها: تكتشف وجهات ومعالم، تخطط رحلة مع أصدقائك
          وتدير ميزانيتها وجدولها، وتسأل "سند" دليلك الذكي للسفر عن أفضل وقت ومكان للزيارة.
        </Text>
        <Text style={styles.paragraph}>
          نضيف ونطوّر مزايا جديدة باستمرار بناءً على ملاحظاتكم.
        </Text>
        <View style={styles.links}>
          <ListRow icon="document-text-outline" label="الشروط والأحكام" onPress={() => navigation.navigate('Terms')} />
          <RowDivider />
          <ListRow icon="shield-checkmark-outline" label="سياسة الخصوصية" onPress={() => navigation.navigate('PrivacyPolicy')} />
        </View>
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
  body: { padding: spacing.lg, paddingBottom: spacing.xxl, alignItems: 'center' },
  iconWrap: {
    width: 84,
    height: 84,
    borderRadius: radius.lg,
    overflow: 'hidden',
    marginTop: spacing.lg,
    marginBottom: spacing.md,
  },
  links: {
    alignSelf: 'stretch',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    overflow: 'hidden',
    marginTop: spacing.lg,
  },
  icon: { width: '100%', height: '100%' },
  appName: { color: colors.text, fontSize: fontSize.title, fontWeight: '700' },
  version: { color: colors.textFaint, fontSize: fontSize.base, marginTop: 2, marginBottom: spacing.xl },
  paragraph: {
    color: colors.textMuted,
    fontSize: fontSize.body,
    lineHeight: 22,
    textAlign: 'right',
    marginBottom: spacing.md,
    alignSelf: 'stretch',
  },
});
