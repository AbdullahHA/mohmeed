import { CalculationMethod, Coordinates, PrayerTimes, Qibla } from 'adhan';
import { haversineDistanceKm, type Coordinate } from './geo';
import { isRamadan } from './occasions';

/** `country` as the city has it: the box below holds the neighbours too. */
export type PrayerPlace = Coordinate & { country: string };

export type PrayerName = 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export const PRAYER_LABELS: Record<PrayerName, string> = {
  fajr: 'الفجر',
  sunrise: 'الشروق',
  dhuhr: 'الظهر',
  asr: 'العصر',
  maghrib: 'المغرب',
  isha: 'العشاء',
};

const SAUDI_BOUNDS = { minLat: 16, maxLat: 32.5, minLng: 34.5, maxLng: 56 };

function isInSaudiArabia(coord: Coordinate): boolean {
  return (
    coord.latitude >= SAUDI_BOUNDS.minLat &&
    coord.latitude <= SAUDI_BOUNDS.maxLat &&
    coord.longitude >= SAUDI_BOUNDS.minLng &&
    coord.longitude <= SAUDI_BOUNDS.maxLng
  );
}

export function getPrayerTimesForDay(coord: PrayerPlace, date: Date): Record<PrayerName, Date> {
  const coordinates = new Coordinates(coord.latitude, coord.longitude);
  const params = isInSaudiArabia(coord) ? CalculationMethod.UmmAlQura() : CalculationMethod.MuslimWorldLeague();
  // In Saudi Arabia isha is two hours after maghrib in Ramadan, not an hour and a half.
  if (coord.country === 'السعودية' && isRamadan(date)) params.ishaInterval = 120;
  const times = new PrayerTimes(coordinates, date, params);
  return {
    fajr: times.fajr,
    sunrise: times.sunrise,
    dhuhr: times.dhuhr,
    asr: times.asr,
    maghrib: times.maghrib,
    isha: times.isha,
  };
}

export function getNextPrayer(coord: PrayerPlace, now: Date): { name: PrayerName; at: Date } {
  const order: PrayerName[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
  // Far to the west the city is still in the phone's yesterday.
  for (const day of [-1, 0]) {
    const times = getPrayerTimesForDay(coord, new Date(now.getTime() + day * 86400000));
    const name = order.find((n) => times[n].getTime() > now.getTime());
    if (name) return { name, at: times[name] };
  }
  const tomorrow = getPrayerTimesForDay(coord, new Date(now.getTime() + 86400000));
  return { name: 'fajr', at: tomorrow.fajr };
}

const KAABA: Coordinate = { latitude: 21.4225, longitude: 39.8262 };
const SIDES = ['الشمال', 'الشمال الشرقي', 'الشرق', 'الجنوب الشرقي', 'الجنوب', 'الجنوب الغربي', 'الغرب', 'الشمال الغربي'];

/** "الجنوب الغربي". Null in Makkah, where it changes from one street to the next. */
export function qiblaSide(coord: Coordinate): string | null {
  if (haversineDistanceKm(coord, KAABA) < 25) return null;
  return SIDES[Math.round(Qibla(new Coordinates(coord.latitude, coord.longitude)) / 45) % 8];
}

/** `timeZone` is where the time is for, not where the phone is. */
export function formatTime(date: Date, timeZone?: string): string {
  return date.toLocaleTimeString('ar-SA-u-ca-gregory-nu-latn', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone });
}

export function formatCountdown(ms: number): string {
  const totalMinutes = Math.max(0, Math.round(ms / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) return `بعد ${hours} س ${minutes} د`;
  return `بعد ${minutes} د`;
}
