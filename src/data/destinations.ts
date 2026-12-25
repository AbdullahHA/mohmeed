import type { ImageSourcePropType } from 'react-native';

export type Destination = {
  id: string;
  name: string;
  country: string;
  tagline: string;
  image: ImageSourcePropType;
  trending?: boolean;
  bestMonths: number[];
  whyVisit: string;
  topHotels: string[];
  topRestaurants: string[];
  interests: string[];
  latitude?: number;
  longitude?: number;
  /** From the dashboard. Read it with `timeZoneOf`. */
  timezone?: string;
};

export const INTEREST_TAGS = ['مغامرة', 'شواطئ', 'ثقافة', 'عائلي', 'رومانسي', 'طبيعة'] as const;

export const destinations: Destination[] = [
  {
    id: 'alula',
    name: 'العلا',
    country: 'السعودية',
    tagline: 'آثار عمرها آلاف السنين وسماء بلا حدود',
    image: require('../assets/images/alula.png'),
    trending: true,
    bestMonths: [10, 11, 12, 1, 2],
    whyVisit: 'أجواء معتدلة ومهرجان الشتاء ينشط الوجهة بالفعاليات والحرف.',
    topHotels: ['Habitas AlUla', 'Shaden Resort', 'Our Habitas AlUla'],
    topRestaurants: ['مطعم صحارى', 'Somewhere Cafe', 'مطعم الفرن'],
    interests: ['مغامرة', 'ثقافة'],
    latitude: 26.6097,
    longitude: 37.9154,
    timezone: 'Asia/Riyadh',
  },
  {
    id: 'redsea',
    name: 'البحر الأحمر',
    country: 'السعودية',
    tagline: 'الوجهة التي يتحدث عنها الجميع',
    image: require('../assets/images/redsea.png'),
    bestMonths: [3, 4, 5, 10, 11],
    whyVisit: 'مياه فيروزية وشعاب مرجانية ومنتجعات جزرية بعيدة عن الزحام.',
    topHotels: ['Six Senses Southern Dunes', 'St. Regis Red Sea Resort'],
    topRestaurants: ['Turquoiz', 'Kaia'],
    interests: ['شواطئ', 'مغامرة'],
    latitude: 25.0167,
    longitude: 37.2667,
    timezone: 'Asia/Riyadh',
  },
  {
    id: 'marbella',
    name: 'ماربيا',
    country: 'إسبانيا',
    tagline: 'أجواء شاطئية ورحلات بحرية',
    image: require('../assets/images/marbella.png'),
    bestMonths: [6, 7, 8],
    whyVisit: 'صيف أوروبي حيوي بين الشواطئ والمارينا والحياة الليلية.',
    topHotels: ['Puente Romano', 'Marbella Club Hotel'],
    topRestaurants: ['Nobu Marbella', 'La Sala by the Sea'],
    interests: ['شواطئ', 'رومانسي'],
    latitude: 36.5099,
    longitude: -4.8863,
    timezone: 'Europe/Madrid',
  },
  {
    id: 'riyadh',
    name: 'الرياض',
    country: 'السعودية',
    tagline: 'حيث يلتقي التراث بالحداثة',
    image: require('../assets/images/riyadh.png'),
    bestMonths: [11, 12, 1, 2, 3],
    whyVisit: 'شتاء لطيف يناسب التجول في بوليفارد رياض سيتي وحي الدرعية.',
    topHotels: ['Kimpton KAFD Riyadh by IHG', 'Ritz-Carlton Riyadh'],
    topRestaurants: ['مطعم بوابة الدرعية', 'Angelina Riyadh'],
    interests: ['ثقافة', 'عائلي'],
    latitude: 24.7136,
    longitude: 46.6753,
    timezone: 'Asia/Riyadh',
  },
  {
    id: 'jeddah',
    name: 'جدة',
    country: 'السعودية',
    tagline: 'عروس البحر الأحمر',
    image: require('../assets/images/jeddah.png'),
    bestMonths: [11, 12, 1, 2, 3, 4],
    whyVisit: 'كورنيش بحري وأمسيات شتوية وأجواء تاريخية في البلد.',
    topHotels: ['Rosewood Jeddah', 'InterContinental Jeddah'],
    topRestaurants: ['Byblos', 'Al Nakheel Seafood'],
    interests: ['شواطئ', 'عائلي'],
    latitude: 21.4858,
    longitude: 39.1925,
    timezone: 'Asia/Riyadh',
  },
  {
    id: 'abha',
    name: 'أبها',
    country: 'السعودية',
    tagline: 'برودة الجبال وسحاب يلامس القمم',
    image: require('../assets/images/abha.png'),
    bestMonths: [6, 7, 8, 9],
    whyVisit: 'مصيف جبلي منعش هرباً من حرارة الصيف مع تلفريك السودة.',
    topHotels: ['Boudl Abha', 'Abha Palace Hotel'],
    topRestaurants: ['مطعم شذا أبها', 'Cafe Rosto'],
    interests: ['طبيعة', 'مغامرة'],
    latitude: 18.2164,
    longitude: 42.5053,
    timezone: 'Asia/Riyadh',
  },
];

/** A zone this phone knows. One it doesn't throws, in the middle of drawing the page. */
function isKnownZone(timeZone: string | undefined): timeZone is string {
  if (!timeZone) return false;
  try {
    new Date().toLocaleTimeString('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Where a city's clock is: what the dashboard says, or the copy in the app.
 * Undefined means the phone's own clock. */
export function timeZoneOf(city: Destination | undefined): string | undefined {
  return [city?.timezone, destinations.find((d) => d.id === city?.id)?.timezone].find(isKnownZone);
}
