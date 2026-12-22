// Tasteful, fixed-Gregorian-date occasion theming for the home screen.
// Deliberately limited to dates that are the same every Gregorian year —
// no Hijri/lunar guessing here (see src/lib/hijri.ts for that separate,
// deliberate feature, which this does not touch).
export type Occasion = {
  id: string;
  title: string;
  subtitle: string;
  emoji: string;
  /** Only set for the New Year's countdown window. */
  daysUntil?: number;
};

/** Returns at most one active occasion for `now`. If a day could match more
 * than one window, the first matching branch below wins. */
export function getActiveOccasion(now: Date = new Date()): Occasion | null {
  const month = now.getMonth() + 1;
  const day = now.getDate();

  // يوم التأسيس السعودي — 22 فبراير
  if (month === 2 && day === 22) {
    return {
      id: 'founding-day',
      title: 'يوم التأسيس 🇸🇦',
      subtitle: 'كل عام ووطننا بخير',
      emoji: '🇸🇦',
    };
  }

  // اليوم الوطني السعودي — 23 سبتمبر
  if (month === 9 && day === 23) {
    return {
      id: 'national-day',
      title: 'اليوم الوطني السعودي 🎉',
      subtitle: 'كل عام ووطننا بخير',
      emoji: '🎉',
    };
  }

  // New Year's — a countdown banner for the last ~12 days of December,
  // then a one-day "happy new year" banner on Jan 1st.
  if (month === 12 && day >= 20) {
    const newYearsDay = new Date(now.getFullYear() + 1, 0, 1);
    const daysUntil = Math.max(0, Math.ceil((newYearsDay.getTime() - now.getTime()) / 86400000));
    return {
      id: 'new-year-countdown',
      title: 'ترقبوا السنة الجديدة',
      subtitle: `باقي ${daysUntil} ${daysUntil === 1 ? 'يوم' : 'أيام'} على ${now.getFullYear() + 1}`,
      emoji: '🎆',
      daysUntil,
    };
  }
  if (month === 1 && day === 1) {
    return {
      id: 'new-year-day',
      title: 'سنة جديدة سعيدة 🎉',
      subtitle: `كل عام وأنت بخير — ${now.getFullYear()}`,
      emoji: '🎆',
    };
  }

  return null;
}
