import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, SafeAreaView, View, StyleSheet, ScrollView } from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useContent } from '../context/ContentContext';
import { Alert } from '../lib/alert';
import { supabase } from '../lib/supabase';
import EmptyState from '../components/EmptyState';
import PlaceList from '../components/PlaceList';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'CuratedList'>;

export default function CuratedListScreen() {
  const navigation = useNavigation<Nav>();
  const { listId, title } = useRoute<Route>().params;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { places, destinations, refresh } = useContent();
  const [placeIds, setPlaceIds] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await supabase
      .from('curated_list_items')
      .select('place_id')
      .eq('list_id', listId)
      .order('sort_order', { ascending: true });
    if (error) setFailed(true);
    else setPlaceIds((data ?? []).map((r) => r.place_id));
    return !error;
  }, [listId]);

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    const [loaded] = await Promise.all([load(), refresh()]);
    setRefreshing(false);
    if (!loaded) Alert.alert('ما قدرنا نحدّثها', 'تأكد من الاتصال وحاول مرة ثانية.');
  };

  const listPlaces = useMemo(() => {
    const byId = new Map(places.map((p) => [p.id, p]));
    return (placeIds ?? []).map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => !!p);
  }, [placeIds, places]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle} numberOfLines={1}>{title}</Text>
        <HeaderSpacer />
      </View>

      {placeIds === null ? (
        failed ? (
          <EmptyState
            icon="cloud-offline-outline"
            title="ما قدرنا نحمّلها"
            subtitle="تأكد من الاتصال وحاول مرة ثانية."
            actionLabel="حاول مرة ثانية"
            onAction={load}
          />
        ) : (
          <ActivityIndicator color={colors.primaryInk} style={styles.loading} />
        )
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.body}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primaryInk} />}
        >
          {listPlaces.length === 0 ? (
            <EmptyState icon="list-outline" title="القائمة فاضية الحين" subtitle="نجمع أماكنها، وتلقاها هنا أول ما تجهز." />
          ) : (
            <PlaceList
              places={listPlaces}
              keepOrder
              largeFirst
              whereOf={(place) => destinations.find((d) => d.id === place.destinationId)?.name}
            />
          )}
        </ScrollView>
      )}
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
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', flex: 1, textAlign: 'center' },
  loading: { marginTop: spacing.xxl },
  body: { padding: spacing.lg, paddingBottom: spacing.xxl },
});
