// The seasonal banner on Home and the page it opens. Dates come from fixed
// lists, so the same day gives the same occasion on every phone.

export type OccasionId = 'new-year' | 'ramadan' | 'eid-fitr' | 'eid-adha' | 'founding-day' | 'national-day';

export type Occasion = {
  id: OccasionId;
  emoji: string;
  /** Banner. */
  title: string;
  subtitle: string;
  /** Page. */
  headline: string;
  body: string;
  /** The question سند gets from the page. */
  question: string;
  /** 0 once the occasion has started. */
  daysUntil: number;
  month: number;
  saudiOnly: boolean;
  /** Hijri dates are confirmed by moon sighting, so the page says so. */
  sighting: boolean;
};

type Copy = { title: string; subtitle?: string; headline: string; body: string };

type Definition = {
  id: OccasionId;
  emoji: string;
  /** Used in "باقي 5 أيام على …". */
  name: (start: Date) => string;
  leadDays: number;
  lastsDays: number;
  starts: (year: number) => string[];
  saudiOnly?: boolean;
  sighting?: boolean;
  question: string;
  before: Copy;
  during: Copy;
};

// Umm al-Qura calendar, first day of each.
const RAMADAN = ['2027-02-08', '2028-01-28', '2029-01-16', '2030-01-05', '2030-12-26', '2031-12-16', '2032-12-04', '2033-11-23', '2034-11-12', '2035-11-01'];
const EID_FITR = ['2027-03-09', '2028-02-26', '2029-02-14', '2030-02-04', '2031-01-24', '2032-01-14', '2033-01-03', '2033-12-23', '2034-12-12', '2035-12-01'];
const EID_ADHA = ['2027-05-16', '2028-05-05', '2029-04-24', '2030-04-13', '2031-04-02', '2032-03-22', '2033-03-12', '2034-03-01', '2035-02-19'];

const DEFINITIONS: Definition[] = [
  {
    id: 'new-year',
    emoji: '🎆',
    name: (start) => String(start.getFullYear()),
    leadDays: 12,
    lastsDays: 1,
    starts: (year) => [`${year}-01-01`],
    question: 'وين تنصحني أسافر في رأس السنة؟',
    before: {
      title: 'ترقبوا السنة الجديدة',
      headline: 'ابدأ السنة وأنت مسافر',
      body: 'خطط من الحين، وعِش أول ليلة في السنة في مكان ما تنساه.',
    },
    during: {
      title: 'سنة جديدة سعيدة',
      subtitle: 'كل عام وأنت بخير',
      headline: 'كل عام وأنت بخير',
      body: 'سنة جديدة ووجهات جديدة. وش أول رحلة لك هالسنة؟',
    },
  },
  {
    id: 'ramadan',
    emoji: '🌙',
    name: () => 'رمضان',
    leadDays: 14,
    lastsDays: 3,
    starts: () => RAMADAN,
    sighting: true,
    question: 'وين تنصحني أسافر في رمضان؟',
    before: {
      title: 'رمضان قرّب',
      headline: 'اللهم بلّغنا رمضان',
      body: 'رتب أيامك من الحين، سواء عمرة أو فطور مع الأهل في مدينة ثانية.',
    },
    during: {
      title: 'رمضان كريم',
      subtitle: 'مبارك عليكم الشهر',
      headline: 'مبارك عليكم الشهر',
      body: 'ليالي رمضان لها جو ثاني. شف وين تفطر وتتسحر هالسنة.',
    },
  },
  {
    id: 'eid-fitr',
    emoji: '🎈',
    name: () => 'عيد الفطر',
    leadDays: 21,
    lastsDays: 4,
    starts: () => EID_FITR,
    sighting: true,
    question: 'وين تنصحني أسافر في إجازة عيد الفطر؟',
    before: {
      title: 'عيد الفطر قرّب',
      headline: 'جهّز ثوبك وشماغك',
      body: 'العيد أحلى مع اللي تحبهم. خطط رحلتك من الحين قبل الزحمة.',
    },
    during: {
      title: 'عيدكم مبارك',
      subtitle: 'كل عام وأنتم بخير',
      headline: 'عيدكم مبارك',
      body: 'تقبل الله طاعتكم. باقي من الإجازة وقت لطلعة حلوة.',
    },
  },
  {
    id: 'eid-adha',
    emoji: '🐑',
    name: () => 'عيد الأضحى',
    leadDays: 21,
    lastsDays: 4,
    starts: () => EID_ADHA,
    sighting: true,
    question: 'وين تنصحني أسافر في إجازة عيد الأضحى؟',
    before: {
      title: 'عيد الأضحى قرّب',
      headline: 'إجازة العيد تستاهل رحلة',
      body: 'اجمع أهلك وربعك، وخطط رحلتك من الحين قبل الزحمة.',
    },
    during: {
      title: 'عيدكم مبارك',
      subtitle: 'أضحى مبارك وكل عام وأنتم بخير',
      headline: 'أضحى مبارك',
      body: 'تقبل الله منا ومنكم. باقي من الإجازة وقت لطلعة حلوة.',
    },
  },
  {
    id: 'founding-day',
    emoji: '🏰',
    name: () => 'يوم التأسيس',
    leadDays: 10,
    lastsDays: 1,
    starts: (year) => [`${year}-02-22`],
    saudiOnly: true,
    question: 'وين أروح في السعودية يوم التأسيس؟',
    before: {
      title: 'يوم التأسيس قرّب',
      headline: 'ارجع لأول الحكاية',
      body: 'من الدرعية بدت القصة. خطط زيارة تعيشك أجواء زمان.',
    },
    during: {
      title: 'يوم التأسيس',
      subtitle: 'كل عام ووطننا بخير',
      headline: 'يوم بدينا',
      body: 'كل عام ووطننا بخير. عيش اليوم في مكان يحكي تاريخنا.',
    },
  },
  {
    id: 'national-day',
    emoji: '🇸🇦',
    name: () => 'اليوم الوطني',
    leadDays: 14,
    lastsDays: 1,
    starts: (year) => [`${year}-09-23`],
    saudiOnly: true,
    question: 'وين أروح في السعودية في إجازة اليوم الوطني؟',
    before: {
      title: 'اليوم الوطني قرّب',
      headline: 'احتفل بالوطن في وجهة جديدة',
      body: 'من الجبل للبحر، اختر مكان في السعودية وخطط له من الحين.',
    },
    during: {
      title: 'اليوم الوطني السعودي',
      subtitle: 'كل عام ووطننا بخير',
      headline: 'دام عزك يا وطن',
      body: 'كل عام ووطننا بخير. اطلع واحتفل مع الناس.',
    },
  },
];

function countdown(days: number, name: string): string {
  if (days === 1) return `باقي يوم على ${name}`;
  if (days === 2) return `باقي يومين على ${name}`;
  return `باقي ${days} ${days <= 10 ? 'أيام' : 'يوم'} على ${name}`;
}

/** Whole calendar days from `from` to `to`, whatever the hour. */
function daysBetween(from: Date, to: Date): number {
  const utc = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((utc(to) - utc(from)) / 86400000);
}

function parseDay(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** The occasion to show at `now`: one that is on today, else the nearest one coming. */
export function getActiveOccasion(now: Date = new Date()): Occasion | null {
  let best: { definition: Definition; start: Date; days: number } | null = null;
  for (const definition of DEFINITIONS) {
    const starts = [...new Set([now.getFullYear(), now.getFullYear() + 1].flatMap(definition.starts))];
    for (const iso of starts) {
      const start = parseDay(iso);
      const days = daysBetween(now, start);
      if (days > definition.leadDays || days <= -definition.lastsDays) continue;
      if (!best || Math.max(days, 0) < Math.max(best.days, 0)) best = { definition, start, days };
    }
  }
  if (!best) return null;
  const { definition, start } = best;
  const daysUntil = Math.max(best.days, 0);
  const copy = daysUntil > 0 ? definition.before : definition.during;
  return {
    id: definition.id,
    emoji: definition.emoji,
    title: copy.title,
    subtitle: daysUntil > 0 ? countdown(daysUntil, definition.name(start)) : copy.subtitle ?? '',
    headline: copy.headline,
    body: copy.body,
    question: definition.question,
    daysUntil,
    month: start.getMonth() + 1,
    saudiOnly: definition.saudiOnly ?? false,
    sighting: daysUntil > 0 && (definition.sighting ?? false),
  };
}
