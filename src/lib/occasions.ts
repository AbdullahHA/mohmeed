import type { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import type { HomeCardSettings, HomeCardTexts } from './homeCards';
import { toIsoDate } from './tripDates';

// The seasonal card on Home and the page it opens. Dates come from fixed
// lists, so the same day gives the same occasion on every phone. The dashboard
// has the same dates and words in admin-web/src/lib/homeCards.ts: change both
// together. Staff can move a date or change the words from there.

export type OccasionId = 'new-year' | 'ramadan' | 'eid-fitr' | 'eid-adha' | 'founding-day' | 'national-day';

type IconName = ComponentProps<typeof Ionicons>['name'];

export type Occasion = {
  id: OccasionId;
  /** Its first day, which tells this year's from next year's. */
  start: string;
  icon: IconName;
  /** Card. */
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
  /** Hijri dates are confirmed by moon sighting, so the page says so. */
  sighting: boolean;
};

type Copy = { title: string; subtitle?: string; headline: string; body: string };

type Definition = {
  id: OccasionId;
  icon: IconName;
  /** Used in "باقي 5 أيام على …". */
  name: (start: Date) => string;
  starts: (year: number) => string[];
  /** A Saudi day: what everyone else reads. Staff's words are for Saudis. */
  abroad?: { name: string; before: Copy; during: Copy };
  sighting?: boolean;
  question: string;
  before: Copy;
  during: Copy;
};

// Umm al-Qura calendar, first day of each.
const RAMADAN = ['2027-02-08', '2028-01-28', '2029-01-16', '2030-01-05', '2030-12-26', '2031-12-16', '2032-12-04', '2033-11-23', '2034-11-12', '2035-11-01'];
const EID_FITR = ['2027-03-09', '2028-02-26', '2029-02-14', '2030-02-04', '2031-01-24', '2032-01-14', '2033-01-03', '2033-12-23', '2034-12-12', '2035-12-01'];
/** By the same dates, on the day `date` is on this phone. */
export function isRamadan(date: Date): boolean {
  const today = toIsoDate(date);
  return RAMADAN.some((start, i) => today >= start && today < EID_FITR[i]);
}

const EID_ADHA = ['2027-05-16', '2028-05-05', '2029-04-24', '2030-04-13', '2031-04-02', '2032-03-22', '2033-03-12', '2034-03-01', '2035-02-19'];

const DEFINITIONS: Definition[] = [
  {
    id: 'new-year',
    icon: 'sparkles',
    name: (start) => String(start.getFullYear()),
    starts: (year) => [`${year}-01-01`],
    question: 'وين تنصحني أسافر في رأس السنة؟',
    before: {
      title: 'السنة الجديدة قربت',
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
    icon: 'moon',
    name: () => 'رمضان',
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
    icon: 'balloon',
    name: () => 'عيد الفطر',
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
    icon: 'sunny',
    name: () => 'عيد الأضحى',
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
    icon: 'business',
    name: () => 'يوم التأسيس',
    starts: (year) => [`${year}-02-22`],
    abroad: {
      name: 'يوم التأسيس السعودي',
      before: {
        title: 'يوم التأسيس السعودي قرّب',
        headline: 'وقت حلو تزور الدرعية',
        body: 'فعاليات تراثية في الدرعية وباقي المدن. رتب زيارتك من الحين.',
      },
      during: {
        title: 'يوم التأسيس السعودي',
        subtitle: '22 فبراير',
        headline: 'يوم التأسيس السعودي',
        body: 'فعاليات تراثية اليوم في الدرعية وباقي المدن.',
      },
    },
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
    icon: 'flag',
    name: () => 'اليوم الوطني',
    starts: (year) => [`${year}-09-23`],
    abroad: {
      name: 'اليوم الوطني السعودي',
      before: {
        title: 'اليوم الوطني السعودي قرّب',
        headline: 'وقت حلو تزور السعودية',
        body: 'فعاليات وألعاب نارية في أغلب المدن. رتب زيارتك من الحين.',
      },
      during: {
        title: 'اليوم الوطني السعودي',
        subtitle: '23 سبتمبر',
        headline: 'اليوم الوطني السعودي',
        body: 'فعاليات وألعاب نارية اليوم في أغلب المدن.',
      },
    },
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
export function daysBetween(from: Date, to: Date): number {
  const utc = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((utc(to) - utc(from)) / 86400000);
}

function parseDay(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** How far staff can move an occasion. */
const MAX_MOVE_DAYS = 30;

/** Staff's date replaces only the year it was meant for, so the next one comes from the list again. */
function movedStarts(starts: string[], startOn: string | null): string[] {
  if (!startOn) return starts;
  const distance = (iso: string) => Math.abs(daysBetween(parseDay(iso), parseDay(startOn)));
  const nearest = starts.reduce((a, b) => (distance(b) < distance(a) ? b : a));
  return distance(nearest) > MAX_MOVE_DAYS ? starts : starts.map((iso) => (iso === nearest ? startOn : iso));
}

function withStaffWords(copy: Copy, texts: HomeCardTexts, when: 'before' | 'during'): Copy {
  const own = (field: 'Title' | 'Subtitle' | 'Headline' | 'Body') =>
    (texts as Record<string, unknown>)[`${when}${field}`]?.toString().trim() || null;
  return {
    title: own('Title') ?? copy.title,
    subtitle: own('Subtitle') ?? copy.subtitle,
    headline: own('Headline') ?? copy.headline,
    body: own('Body') ?? copy.body,
  };
}

/** The occasion to show at `now`: one that is on today, else the nearest one coming. */
export function getActiveOccasion(now: Date, cards: HomeCardSettings, saudi: boolean): Occasion | null {
  let best: { definition: Definition; iso: string; start: Date; days: number } | null = null;
  for (const definition of DEFINITIONS) {
    const { enabled, leadDays, lastsDays, startOn } = cards[definition.id];
    if (!enabled) continue;
    const starts = [...new Set([now.getFullYear(), now.getFullYear() + 1].flatMap(definition.starts))];
    for (const iso of movedStarts(starts, startOn)) {
      const start = parseDay(iso);
      const days = daysBetween(now, start);
      if (days > leadDays || days <= -lastsDays) continue;
      if (!best || Math.max(days, 0) < Math.max(best.days, 0)) best = { definition, iso, start, days };
    }
  }
  if (!best) return null;
  const { definition, start } = best;
  const daysUntil = Math.max(best.days, 0);
  const when = daysUntil > 0 ? 'before' : 'during';
  const abroad = saudi ? undefined : definition.abroad;
  const copy = abroad ? abroad[when] : withStaffWords(definition[when], cards[definition.id].texts, when);
  return {
    id: definition.id,
    start: best.iso,
    icon: definition.icon,
    title: copy.title,
    subtitle: daysUntil > 0 ? countdown(daysUntil, abroad?.name ?? definition.name(start)) : copy.subtitle ?? '',
    headline: copy.headline,
    body: copy.body,
    question: definition.question,
    daysUntil,
    month: start.getMonth() + 1,
    sighting: daysUntil > 0 && (definition.sighting ?? false),
  };
}
