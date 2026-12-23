import React from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ImageBackground,
} from 'react-native';
import Text from '../components/Text';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { heroDestination } from '../data/destinations';
import { useAppState } from '../context/AppState';
import { useContent } from '../context/ContentContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import type { RootStackParamList } from '../navigation/types';
import { countDays } from '../lib/tripDates';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function TripTemplatesScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const { tripTemplates } = useAppState();
  const { destinations } = useContent();
  const { requireAccount } = useRequireAccount();

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} activeOpacity={0.8} accessibilityLabel="رجوع" hitSlop={12}>
          <Ionicons name="arrow-forward" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>قوالب الرحلات</Text>
        <TouchableOpacity
          style={styles.createButton}
          activeOpacity={0.85}
          onPress={() => requireAccount('template', () => navigation.navigate('CreateTripTemplate'))}
          hitSlop={8}
        >
          <Ionicons name="add" size={16} color={colors.textOnPrimary} />
        </TouchableOpacity>
      </View>

      <FlatList
        data={tripTemplates}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => {
          const destination = destinations.find((d) => d.id === item.destinationId);
          return (
            <TouchableOpacity
              style={styles.card}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('TripTemplateDetail', { templateId: item.id })}
            >
              <ImageBackground
                source={destination?.image ?? heroDestination.image}
                style={styles.cardImage}
                imageStyle={styles.cardImageRadius}
              >
                <View style={styles.cardOverlay} />
                {item.isMine ? (
                  <View style={styles.mineBadge}>
                    <Text style={styles.mineBadgeText}>من إنشائك</Text>
                  </View>
                ) : null}
                <View style={styles.cardTextWrap}>
                  <Text style={styles.cardTitle}>{item.title}</Text>
                  <Text style={styles.cardSubtitle}>
                    {destination?.name} · {countDays(item.days)} · بواسطة {item.authorName}
                  </Text>
                </View>
              </ImageBackground>
            </TouchableOpacity>
          );
        }}
      />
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
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  createButton: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { padding: spacing.lg, paddingBottom: spacing.xxl },
  card: {
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
  },
  cardImage: { width: '100%', height: 150, justifyContent: 'flex-end' },
  cardImageRadius: {},
  cardOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.overlay,
  },
  mineBadge: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  mineBadgeText: { color: colors.textOnPrimary, fontSize: fontSize.small, fontWeight: '700' },
  cardTextWrap: { padding: spacing.md },
  cardTitle: { color: colors.textOnPrimary, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  cardSubtitle: { color: 'rgba(255,255,255,0.85)', fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
});
