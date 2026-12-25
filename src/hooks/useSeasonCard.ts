import { useMemo } from 'react';
import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useRegion } from '../context/RegionContext';
import { countOf, DAYS } from '../lib/arabicCount';
import type { HomeCardKey } from '../lib/homeCards';
import { getActiveOccasion } from '../lib/occasions';
import { comingHoliday } from '../lib/schoolHolidays';
import { daysBetween, formatTripDate, formatTripDateRange, toIsoDate } from '../lib/tripDates';
import { getYearWrappedStats, isBirthdayToday, isWrappedSeason } from '../lib/yearWrapped';
import type { RootStackParamList } from '../navigation/types';
import type useHomeCards from './useHomeCards';
import useIsSaudi from './useIsSaudi';
import useSchoolHolidays from './useSchoolHolidays';

export type SeasonCard = {
  key: HomeCardKey;
  /** Tells this year's card from next year's. */
  instance: string;
  daysUntil: number;
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  subtitle: string;
  /** What a tap does, when the title doesn't say it. */
  action?: string;
  onPress: () => void;
};

/** The one seasonal card on Home: what is on today first, then what comes soonest. */
export default function useSeasonCard(cards: ReturnType<typeof useHomeCards>, currentHour: number): SeasonCard | null {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { trips, tripsLoading } = useAppState();
  const { profile } = useAuth();
  const { country } = useRegion();
  const schoolHolidays = useSchoolHolidays(currentHour);
  const saudi = useIsSaudi();
  const { settings } = cards;
  const now = useMemo(() => new Date(currentHour), [currentHour]);
  const today = toIsoDate(now);

  const occasion = useMemo(() => getActiveOccasion(now, settings, saudi), [now, settings, saudi]);
  const isBirthday = isBirthdayToday(profile?.birthDate ?? null);
  const travelYear = useMemo(() => {
    if (isBirthday || !isWrappedSeason(now, settings['year-wrapped'])) return null;
    const stats = getYearWrappedStats(trips, now);
    return stats.tripsCount > 0 ? stats.year : null;
  }, [isBirthday, now, trips, settings]);
  const holiday = useMemo(() => {
    // They are Saudi schools' holidays. Until the trips are here, there may be one in it.
    if (country.code !== 'SA' || (profile && tripsLoading)) return null;
    const next = comingHoliday(schoolHolidays, trips, today);
    const daysUntil = next ? daysBetween(today, next.startsOn) : 0;
    return next && daysUntil <= settings['school-holiday'].leadDays ? { ...next, daysUntil } : null;
  }, [country.code, profile, tripsLoading, today, schoolHolidays, trips, settings]);

  const readyTrips = { action: 'شوف خطط جاهزة', onPress: () => navigation.navigate('ReadyTrips') };
  const all: (SeasonCard | null)[] = [
    isBirthday
      ? {
          key: 'birthday',
          instance: String(now.getFullYear()),
          daysUntil: 0,
          icon: 'gift-outline',
          title: 'عيد ميلاد سعيد!',
          subtitle: 'شوف سنتك في السفر',
          onPress: () => navigation.navigate('YearWrapped'),
        }
      : null,
    occasion
      ? {
          key: occasion.id,
          instance: occasion.start,
          daysUntil: occasion.daysUntil,
          icon: occasion.icon,
          title: occasion.title,
          subtitle: occasion.subtitle,
          onPress: () => navigation.navigate('Occasion'),
          // Before an Eid people are choosing where to go.
          ...(occasion.id.startsWith('eid-') && occasion.daysUntil > 0 ? readyTrips : null),
        }
      : null,
    travelYear
      ? {
          key: 'year-wrapped',
          instance: String(travelYear),
          // About the year that ends with December.
          daysUntil: Math.max(0, daysBetween(today, `${travelYear + 1}-01-01`)),
          icon: 'airplane-outline',
          title: `سنتك في السفر ${travelYear}`,
          subtitle: 'شوف وين رحت وشاركها ربعك',
          onPress: () => navigation.navigate('YearWrapped'),
        }
      : null,
    holiday
      ? {
          key: 'school-holiday',
          instance: holiday.startsOn,
          daysUntil: holiday.daysUntil,
          icon: 'calendar-outline',
          title: `إجازتك الجاية: ${holiday.name.replace(/^إجازة\s+/, '')}`,
          subtitle: `باقي ${countOf(holiday.daysUntil, DAYS)} · ${
            holiday.endsOn ? formatTripDateRange(holiday.startsOn, holiday.endsOn) : `تبدأ ${formatTripDate(holiday.startsOn)}`
          }`,
          ...(holiday.name.includes('عيد')
            ? readyTrips
            : {
                action: 'خطط رحلة بهالتواريخ',
                onPress: () =>
                  navigation.navigate('CreateTrip', { startDate: holiday.startsOn, endDate: holiday.endsOn ?? undefined }),
              }),
        }
      : null,
  ];
  return (
    all
      .filter((card): card is SeasonCard => !!card && cards.isVisible(card.key, card.instance))
      .sort((a, b) => a.daysUntil - b.daysUntil)[0] ?? null
  );
}
