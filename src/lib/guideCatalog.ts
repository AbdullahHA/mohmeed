import type { Destination } from '../data/destinations';
import { teamPlansFor } from '../data/tripTemplates';
import type { GuideCard } from '../types';
import { foldArabic } from './arabic';
import { eventDates, eventPrice, loadUpcomingEvents, type EventRow } from './events';
import { isFiller, findAskedCity, sameWord, tokenize } from './guideSearch';
import { supabase } from './supabase';
import { guidePrice, hasApprovedGuides, loadApprovedGuides, type TourGuideRow } from './tourGuides';
import { countOf } from './arabicCount';
import { westernDigits } from './parseNumber';
import { countDays } from './tripDates';

// سند's answers about events, trip packages and tour guides, from the app's own
// tables: free, and never about something that isn't there. A question with a
// word this doesn't understand is left to guide-chat.

export type GuideTopic = 'events' | 'packages' | 'tour_guides';

const MAX_CARDS = 6;
const LOAD_WAIT_MS = 6000;

const GUIDE_WORDS = ['مرشد', 'مرشده', 'مرشدين', 'مرشدون', 'مرشدات', 'دليل', 'دليله', 'ادلاء'];
const TOPIC_WORDS: Record<GuideTopic, string[]> = {
  events: ['فعاليه', 'فعاليات', 'ايفنت', 'ايفنتات'],
  packages: ['باقه', 'باقات', 'بكج', 'بكجات', 'باكج', 'باكجات'],
  tour_guides: GUIDE_WORDS,
};

// «رحلات جاهزة» is what the app calls them. "رحلة" alone asks for a plan.
const READY_WORDS = ['جاهز', 'جاهزه'];
const PLAN_WORDS = ['رحله', 'رحلات', 'برنامج', 'برامج', 'خطه', 'خطط', 'جدول', 'جداول'];

// "رحلات عائلية" are among the ready ones, whichever of these words their names use.
const MANY_PLANS = ['رحلات', 'برامج'];
const FAMILY_WORDS = ['عائله', 'عائلات', 'عائلي', 'عائليه', 'عوايل', 'عوائل', 'اهل', 'اطفال', 'عيال'];
const DAY_COUNTS = [['ثلاث', 'ثلاثه', '3'], ['اربع', 'اربعه', '4'], ['خمس', 'خمسه', '5']];

// What people ask about an event that its card answers.
const EVENT_DETAILS = ['يبدا', 'تبدا', 'ينتهي', 'تنتهي', 'يخلص', 'تخلص', 'موعد', 'مواعيد'];
const PRICE_WORDS = ['كم', 'بكم', 'سعر', 'اسعار', 'تذكره', 'تذاكر'];

// What people ask about a guide. Their page and the chat with them answer it.
const GUIDE_PRICE_WORDS = [...PRICE_WORDS, 'سعره', 'سعرهم', 'يكلف', 'تكلف', 'تكلفه', 'اجره', 'اجرته', 'يكلفني', 'ياخذ', 'رخيص', 'رخيصه', 'ارخص'];
const GUIDE_BOOKING_WORDS = ['احجز', 'نحجز', 'حجز', 'اتواصل', 'نتواصل', 'تواصل', 'اكلم', 'نكلم', 'اراسل', 'نراسل', 'اتفق', 'نتفق'];
const GUIDE_APPLY_WORDS = ['اصير', 'اكون', 'اشتغل', 'اسجل', 'انضم'];
const GUIDE_FILLER = ['كيف', 'كويس', 'كويسه', 'ممتاز', 'ممتازه', 'موثوق', 'موثوقه', 'طريقه', 'معكم', 'انا', 'باليوم', 'الساعه'];
const ENGLISH = ['انجليزي', 'انجليزيه', 'انقليزي', 'انقليزيه', 'انقلش', 'انجلش', 'english'];

// Kinds of events. They only count when an event of ours goes by that word:
// "متى موسم الرياض" does, "متى موسم الأمطار" is a question for guide-chat.
const EVENT_KINDS = [
  ['حفله', 'حفلات'],
  ['مهرجان', 'مهرجانات'],
  ['موسم', 'مواسم'],
  ['معرض', 'معارض'],
  ['سباق', 'سباقات'],
  ['بطوله', 'بطولات'],
  ['فورمولا'],
  ['رالي'],
  ['كاس'],
  ['طنطوره'],
];

const EXTRA_FILLER = [
  'فيه', 'فيها', 'عندكم', 'عندك', 'صاير', 'يصير', 'موجود', 'موجوده', 'متاح', 'متاحه', 'جديد', 'جديده', 'جاي', 'جايه', 'قادم', 'قادمه',
  'حلوه', 'سياحي', 'سياحيه', 'سياحيين', 'سياحيون', 'جاهزه', 'معتمد', 'معتمدين', 'متي', 'تاريخ', 'يتكلم', 'يتكلمون',
  'لغه', 'نحتفل', 'احتفل', 'احتفالات', 'هناك', 'كل', 'الي', 'اللي', 'و', 'او', 'مع', 'ل', 'رحله', 'رحلات',
];

const MONTHS = [
  'يناير', 'فبراير', 'مارس', 'ابريل', 'مايو', 'يونيو', 'يوليو', 'اغسطس', 'سبتمبر', 'اكتوبر', 'نوفمبر', 'ديسمبر',
];

// "شهر 2" and "شهر اثنين" are how many people say February.
const MONTH_NUMBERS = [
  ['1', 'واحد'], ['2', 'اثنين', 'ثنين'], ['3', 'ثلاثه', 'ثلاث'], ['4', 'اربعه', 'اربع'], ['5', 'خمسه', 'خمس'], ['6', 'سته', 'ست'],
  ['7', 'سبعه', 'سبع'], ['8', 'ثمانيه', 'ثمان'], ['9', 'تسعه', 'تسع'], ['10', 'عشره', 'عشر'], ['11', 'احدعش'], ['12', 'اثنعش', 'اطنعش'],
];

const HIJRI_MONTHS = ['محرم', 'صفر', 'ربيع', 'جمادي', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو', 'ذي'];

const WEEKDAYS = [
  ['الاحد'], ['الاثنين', 'الاتنين'], ['الثلاثاء', 'الثلاثا'], ['الاربعاء', 'الاربعا'], ['الخميس'], ['الجمعه'], ['السبت'],
];

const WHATS_ON_WORDS = ['فيه', 'يصير', 'صاير', 'عندكم', 'نحتفل', 'احتفل', 'احتفالات'];

type Period = { from: Date; to: Date; label: string };

function dayStart(base: Date, addDays = 0): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + addDays);
}

/** "هالأسبوع" and "هذا الأسبوع" are the same word here. */
function plain(word: string): string {
  if (word === 'الان') return word;
  let w = word;
  if (/^هال./.test(w) && w.length > 4) w = w.slice(3);
  else if (/^[بوفل]ال/.test(w)) w = w.slice(3);
  else if (w.startsWith('ال') && w.length > 3) w = w.slice(2);
  else if (/^[بفل]/.test(w) && MONTHS.includes(w.slice(1))) w = w.slice(1);
  return w;
}

// "يوم التأسيس" is the name of a day, not today.
const NAMED_DAYS = ['تاسيس', 'وطني', 'علم'];

const UNITS: Record<string, { unit: 'day' | 'week' | 'month'; count?: number }> = {
  يومين: { unit: 'day', count: 2 }, ايام: { unit: 'day' }, يوم: { unit: 'day', count: 1 },
  اسبوع: { unit: 'week', count: 1 }, اسبوعين: { unit: 'week', count: 2 }, اسابيع: { unit: 'week' },
  شهر: { unit: 'month', count: 1 }, شهرين: { unit: 'month', count: 2 }, شهور: { unit: 'month' }, اشهر: { unit: 'month' },
};
const WEEKS = { one: 'أسبوع', two: 'أسبوعين', few: 'أسابيع', many: 'أسبوع' };
const MONTHS_COUNTED = { one: 'شهر', two: 'شهرين', few: 'شهور', many: 'شهر' };

const numberIn = (word: string) => (/^\d{1,2}$/.test(word) ? Number(word) : MONTH_NUMBERS.findIndex((names) => names.includes(word)) + 1);

/** "بعد شهر", "بعد أسبوعين", "بعد 3 أيام". */
function readAfter(words: string[], now: Date): { period: Period; rest: string[] } | null {
  const at = words.findIndex((w, i) => w === 'بعد' && i < words.length - 1);
  if (at < 0) return null;
  const said = numberIn(words[at + 1]);
  const last = at + (said > 0 ? 2 : 1);
  const found = Object.hasOwn(UNITS, words[last] ?? '') ? UNITS[words[last]] : null;
  const count = said || found?.count;
  if (!found || !count) return null;
  // "بعد شهر 2" names a month.
  const next = words[last + 1] ?? '';
  if (found.unit === 'month' && !said && (numberIn(next) > 0 || MONTHS.includes(next))) return null;

  const rest = words.filter((w, i) => (i < at || i > last) && !['الحين', 'الان'].includes(w));
  if (found.unit === 'day') {
    const from = dayStart(now, count);
    return { period: { from, to: dayStart(from, 1), label: `بعد ${countDays(count)}` }, rest };
  }
  if (found.unit === 'week') {
    const from = dayStart(now, count * 7);
    return { period: { from, to: dayStart(from, 7), label: `بعد ${countOf(count, WEEKS)}` }, rest };
  }
  // Said of a month it's a guess, so the week on each side counts too.
  const day = new Date(now.getFullYear(), now.getMonth() + count, now.getDate());
  return { period: { from: dayStart(day, -7), to: dayStart(day, 8), label: `بعد ${countOf(count, MONTHS_COUNTED)}` }, rest };
}

/** Takes the time out of a question: "هذا الأسبوع", "بكرة", "في يناير". */
export function readPeriod(words: string[], now = new Date()): { period: Period | null; rest: string[] } {
  const p = words.map(plain);
  const without = (...drop: string[]) => words.filter((_, i) => !drop.includes(p[i]));
  const has = (...any: string[]) => any.some((w) => p.includes(w));
  const THIS = ['هذا', 'هذي', 'هذه', 'ذا'];
  const NEXT = ['جاي', 'جايه', 'قادم', 'مقبل'];
  const next = has(...NEXT);

  const namedDay = p.findIndex((w, i) => /^[بفل]?يوم$/.test(w) && NAMED_DAYS.includes(p[i + 1]));
  if (namedDay >= 0) return readPeriod(words.filter((_, i) => i !== namedDay), now);
  // "بعد كم يوم" asks when it is, and "شهر رمضان" is known to no list here.
  if (has('كم') && has('باقي', 'يوم', 'ايام', 'اسبوع', 'شهر')) return { period: null, rest: without('كم', 'بعد', 'باقي', 'يوم', 'ايام', 'اسبوع', 'شهر') };
  if (p.some((w, i) => w === 'شهر' && HIJRI_MONTHS.includes(p[i + 1]))) return { period: null, rest: words };
  const after = readAfter(words, now);
  if (after) return after;

  if (has('ويكند') || (has('نهايه', 'اخر') && has('اسبوع'))) {
    // Thursday evening to Saturday. On those days it is the one already on.
    const day = now.getDay();
    const toThursday = day === 5 ? -1 : day === 6 ? -2 : 4 - day;
    const from = dayStart(now, toThursday + (next && toThursday <= 0 ? 7 : 0));
    return {
      period: { from: from > now ? from : now, to: dayStart(from, 3), label: next ? 'نهاية الأسبوع الجاي' : 'نهاية هالأسبوع' },
      rest: without('ويكند', 'نهايه', 'اخر', 'اسبوع', ...THIS, ...NEXT),
    };
  }
  if (has('اسبوع')) {
    const rest = without('اسبوع', ...THIS, ...NEXT);
    if (next) {
      const sunday = dayStart(now, 7 - now.getDay());
      return { period: { from: sunday, to: dayStart(sunday, 7), label: 'الأسبوع الجاي' }, rest };
    }
    return { period: { from: now, to: dayStart(now, 7), label: 'خلال 7 أيام' }, rest };
  }
  const saidYear = Number(p.find((w) => /^20\d\d$/.test(w))) || null;
  const byName = MONTHS.findIndex((m) => p.includes(m));
  const number = byName < 0 ? p[p.indexOf('شهر') + 1] : undefined;
  const month = byName >= 0 ? byName : has('شهر') && number ? MONTH_NUMBERS.findIndex((names) => names.includes(number)) : -1;
  if (month >= 0) {
    const year = saidYear ?? now.getFullYear() + (month < now.getMonth() ? 1 : 0);
    const start = new Date(year, month, 1);
    return {
      period: { from: start > now ? start : now, to: new Date(year, month + 1, 1), label: `في ${MONTHS[month]}` },
      rest: without('شهر', byName >= 0 ? MONTHS[month] : number!, String(year)),
    };
  }
  // "شهر العسل" is a kind of trip, not a date.
  if (has('شهر') && !has('عسل')) {
    const start = next ? new Date(now.getFullYear(), now.getMonth() + 1, 1) : now;
    return {
      period: { from: start, to: new Date(start.getFullYear(), start.getMonth() + 1, 1), label: next ? 'الشهر الجاي' : 'هالشهر' },
      rest: without('شهر', ...THIS, ...NEXT),
    };
  }
  if (has('راس', 'براس', 'لراس') && has('سنه') && !has('هجري', 'هجريه')) {
    // The night of 31 December and the day after it.
    const eve = new Date(now.getFullYear() - (now.getMonth() === 0 && now.getDate() === 1 ? 1 : 0), 11, 31);
    return {
      period: { from: eve > now ? eve : now, to: dayStart(eve, 2), label: 'ليلة رأس السنة' },
      rest: without('راس', 'براس', 'لراس', 'سنه', 'ليله', 'يوم', 'ميلادي', 'ميلاديه'),
    };
  }
  if (saidYear || words.includes('هالسنه') || (has('سنه') && has(...THIS, ...NEXT, 'جديد', 'جديده'))) {
    // In January the new year is the one that just began.
    const newYear = has('جديد', 'جديده') && now.getMonth() > 0;
    const year = saidYear ?? now.getFullYear() + (next || newYear ? 1 : 0);
    const start = new Date(year, 0, 1);
    return {
      period: { from: start > now ? start : now, to: new Date(year + 1, 0, 1), label: `في ${year}` },
      rest: without('سنه', String(year), 'جديد', 'جديده', ...THIS, ...NEXT),
    };
  }
  // "الاثنين" with its article: "اثنين" is a number, and "احد" is someone.
  const isDay = (word: string, names: string[]) => names.some((n) => word === n || word === `ب${n}` || word === `ه${n}`);
  const weekday = WEEKDAYS.findIndex((names) => words.some((w) => isDay(w, names)));
  if (weekday >= 0) {
    const ahead = (weekday - now.getDay() + 7) % 7;
    const from = dayStart(now, ahead === 0 && next ? 7 : ahead);
    const drop = ['يوم', 'ليله', ...THIS, ...NEXT];
    return {
      period: { from: from > now ? from : now, to: dayStart(from, 1), label: `يوم ${from.toLocaleDateString('ar', { weekday: 'long' })}` },
      rest: words.filter((w, i) => !isDay(w, WEEKDAYS[weekday]) && !drop.includes(p[i])),
    };
  }
  if (has('بعد') && has('بكره', 'بكرا')) {
    return { period: { from: dayStart(now, 2), to: dayStart(now, 3), label: 'بعد بكرة' }, rest: without('بعد', 'بكره', 'بكرا') };
  }
  if (has('بكره', 'بكرا', 'غدا')) {
    return { period: { from: dayStart(now, 1), to: dayStart(now, 2), label: 'بكرة' }, rest: without('بكره', 'بكرا', 'غدا') };
  }
  if (has('يوم', 'ليله', 'الحين', 'حين', 'الان', 'اليوم', 'الليله')) {
    return {
      period: { from: now, to: dayStart(now, 1), label: 'اليوم' },
      rest: without('يوم', 'ليله', 'الحين', 'حين', 'الان', 'اليوم', 'الليله', ...THIS),
    };
  }
  return { period: null, rest: words };
}

export type CatalogQuestion = {
  topic: GuideTopic;
  city: { id: string | null; name: string } | null;
  period: Period | null;
  /** What is left to match against names and categories. */
  filters: string[];
  /** Asked what it costs, too. */
  asksPrice: boolean;
  /** What a question about guides wants, besides seeing them. */
  guideAsk: 'price' | 'booking' | 'apply' | null;
  /** No clear word for events, so only a real match counts as understood. */
  needsMatch: boolean;
};

/** What the question asks for, or null when it isn't about any of the three. */
export function readCatalogQuestion(
  question: string,
  earlierQuestions: string[],
  destinations: Destination[]
): CatalogQuestion | null {
  const words = tokenize(westernDigits(question));
  const found = findAskedCity(words, destinations);
  const afterCity = found ? found.rest : words;
  const timed = readPeriod(afterCity);
  const core = timed.rest.filter((w) => !isFiller(w) && !EXTRA_FILLER.some((f) => sameWord(w, f)));

  const says = (list: string[]) => afterCity.some((w) => list.some((t) => sameWord(w, t)));
  const ready = (says(READY_WORDS) && says(PLAN_WORDS)) || (says(MANY_PLANS) && says(FAMILY_WORDS));

  const topics = (Object.keys(TOPIC_WORDS) as GuideTopic[]).filter((topic) =>
    core.some((w) => TOPIC_WORDS[topic].some((t) => sameWord(w, t)))
  );
  if (topics.length > 1) return null;
  let topic: GuideTopic | undefined = topics[0] ?? (ready ? 'packages' : undefined);
  let needsMatch = false;
  if (!topic) {
    // "وش فيه بالرياض هالأسبوع؟" names no event, but asks for nothing else.
    const asksWhatsOn = !!timed.period && core.length === 0 && words.some((w) => WHATS_ON_WORDS.includes(w));
    const kind = core.some((w) => EVENT_KINDS.flat().some((k) => sameWord(w, k)));
    if (!asksWhatsOn && !kind) return null;
    topic = 'events';
    needsMatch = !asksWhatsOn;
  }
  const coreSays = (list: string[]) => core.some((w) => list.some((t) => sameWord(w, t)));
  const guideAsk =
    topic !== 'tour_guides' ? null
    : coreSays(GUIDE_APPLY_WORDS) || words.some((w, i) => w === 'انا' && GUIDE_WORDS.some((t) => sameWord(words[i + 1] ?? '', t))) ? 'apply'
    : coreSays(GUIDE_BOOKING_WORDS) ? 'booking'
    : coreSays(GUIDE_PRICE_WORDS) ? 'price'
    : null;
  const asked = [
    ...TOPIC_WORDS[topic],
    ...(topic === 'tour_guides' ? [...GUIDE_PRICE_WORDS, ...GUIDE_BOOKING_WORDS, ...GUIDE_APPLY_WORDS, ...GUIDE_FILLER] : []),
    ...(topic === 'packages' ? [...GUIDE_PRICE_WORDS, ...(ready ? [...READY_WORDS, ...PLAN_WORDS] : [])] : []),
    ...(topic === 'events' ? [...EVENT_DETAILS, ...PRICE_WORDS] : []),
  ];
  const filters = core.filter((w) => !asked.some((t) => sameWord(w, t)));
  const asksPrice = topic !== 'tour_guides' && coreSays(topic === 'events' ? PRICE_WORDS : GUIDE_PRICE_WORDS);

  let city = found ? { id: found.id, name: found.name } : null;
  // "وفيه مرشد؟" is about the city asked about before it.
  for (let i = earlierQuestions.length - 1; !city && filters.length === 0 && i >= 0; i -= 1) {
    city = findAskedCity(tokenize(earlierQuestions[i]), destinations);
  }
  return { topic, city, period: timed.period, filters, asksPrice, guideAsk, needsMatch };
}

// "فرنسي" and "الفرنسية" are one language, "بحري" and "بحرية" one kind of trip.
const stem = (word: string) => (word.length > 4 ? word.replace(/(?:يه|ي)$/, '') : word);
const alike = (typed: string, target: string) => sameWord(typed, target) || sameWord(stem(typed), stem(target));

function matchesFilters(filters: string[], ...texts: (string | null | undefined)[]): boolean {
  const words = texts.flatMap((t) => tokenize(t ?? ''));
  return filters.every((filter) => {
    const kind = [...EVENT_KINDS, FAMILY_WORDS, ENGLISH, ...DAY_COUNTS].find((k) => k.some((w) => sameWord(filter, w)));
    return words.some((w) => (kind ? kind.some((k) => sameWord(w, k)) : alike(filter, w) || alike(w, filter)));
  });
}

type PackageRow = {
  id: string;
  title: string;
  destination_id: string | null;
  image_url: string | null;
  category: string | null;
};

async function loadPackages(): Promise<PackageRow[]> {
  const { data, error } = await supabase
    .from('trip_packages')
    .select('id,title,destination_id,image_url,category')
    .eq('is_active', true);
  if (error) throw error;
  return data ?? [];
}

const FRESH_MS = 5 * 60 * 1000;
const loaded = new Map<string, { at: number; rows: unknown[] }>();

async function cached<T>(name: string, load: () => Promise<T[]>): Promise<T[]> {
  const kept = loaded.get(name);
  if (kept && Date.now() - kept.at < FRESH_MS) return kept.rows as T[];
  const rows = await load();
  loaded.set(name, { at: Date.now(), rows });
  return rows;
}

export type CatalogAnswer = {
  text: string;
  cards: GuideCard[];
  /** The guest gets the sign-in button under it. */
  needsAccount?: boolean;
  /** Asked how to become a guide: the button to apply goes under it. */
  guideApply?: boolean;
};

const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ');

/** سند's answer, or null when guide-chat should answer instead. */
export async function answerFromCatalog(
  asked: CatalogQuestion,
  destinations: Destination[],
  userId: string | null,
  isHiddenCity: (id: string | null) => boolean
): Promise<CatalogAnswer | null> {
  try {
    return await Promise.race([
      answer(asked, destinations, userId, isHiddenCity),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), LOAD_WAIT_MS)),
    ]);
  } catch {
    return null;
  }
}

async function answer(
  { topic, city, period, filters, asksPrice, guideAsk, needsMatch }: CatalogQuestion,
  destinations: Destination[],
  userId: string | null,
  isHiddenCity: (id: string | null) => boolean
): Promise<CatalogAnswer | null> {
  const inCity = city ? ` في ${city.name}` : '';
  const cityName = (id: string | null) => destinations.find((d) => d.id === id)?.name;

  if (topic === 'events') {
    const upcoming = await cached<EventRow>('events', loadUpcomingEvents);
    const now = Date.now();
    const sameCity = upcoming.filter(
      (e) => new Date(e.ends_at).getTime() >= now && (!city || foldArabic(e.city).includes(foldArabic(city.name)))
    );
    // "موسم الرياض" holds a city name too, so the whole name is compared.
    const wanted = sameCity.filter((e) => matchesFilters(filters, e.name, e.category));
    if (filters.length > 0 && wanted.length === 0) return null;
    if (needsMatch && wanted.length === 0) return null;
    // Begins or ends within it: tonight's party is still first after it has started.
    const isOnlyThen = (e: EventRow) => !!period && (new Date(e.starts_at) >= period.from || new Date(e.ends_at) <= period.to);
    const inPeriod = period
      ? wanted
          .filter((e) => new Date(e.starts_at) < period.to && new Date(e.ends_at) >= period.from)
          // What happens only then comes before a season that has been on for months.
          .sort((a, b) => Number(isOnlyThen(b)) - Number(isOnlyThen(a)))
      : wanted;
    const card = (e: EventRow): GuideCard => ({
      kind: 'event',
      id: e.id,
      title: e.name,
      subtitle: join(eventDates(e.starts_at, e.ends_at), !city && e.city, eventPrice(e.price_from)),
      imageUrl: e.image_url ?? null,
    });
    const when = period ? ` ${period.label}` : '';
    if (inPeriod.length > 0) {
      const more = inPeriod.length - MAX_CARDS;
      const noPrice = asksPrice && inPeriod.slice(0, MAX_CARDS).every((e) => !eventPrice(e.price_from));
      return {
        text: `هذي الفعاليات اللي عندنا${inCity}${when}:${more > 0 ? ` (وفيه ${more} غيرها في صفحة الفعاليات)` : ''}${noPrice ? '\nالسعر مو مسجل عندنا للحين.' : ''}`,
        cards: inPeriod.slice(0, MAX_CARDS).map(card),
      };
    }
    if (wanted.length > 0) {
      return { text: `ما عندنا فعاليات${inCity}${when}. هذي أقرب الفعاليات الجاية:`, cards: wanted.slice(0, 3).map(card) };
    }
    return { text: `ما عندنا فعاليات مسجلة${inCity}${when} حاليًا.`, cards: [] };
  }

  if (topic === 'packages') {
    const here = (id: string | null) => !isHiddenCity(id) && (!city || id === city.id);
    // The same two lists as the «رحلات جاهزة» page. The plans inside the app need no connection.
    const plans = teamPlansFor(new Date())
      .filter((t) => here(t.destinationId) && matchesFilters(filters, t.title, countDays(t.days)))
      .map((t): GuideCard => ({
        kind: 'template',
        id: t.id,
        title: t.title,
        subtitle: join('رحلة جاهزة', cityName(t.destinationId), countDays(t.days)),
        imageUrl: null,
        destinationId: t.destinationId,
      }));
    const rows = await cached<PackageRow>('packages', loadPackages).catch((error) => {
      if (plans.length === 0) throw error;
      return [];
    });
    const packages = rows
      .filter((r) => here(r.destination_id) && matchesFilters(filters, r.title, r.category))
      .map((r): GuideCard => ({
        kind: 'package',
        id: r.id,
        title: r.title,
        subtitle: join('رحلة جاهزة', cityName(r.destination_id), r.category),
        imageUrl: r.image_url,
        destinationId: r.destination_id,
      }));
    const wanted = [...plans, ...packages];
    if (wanted.length === 0) {
      return filters.length > 0 ? null : { text: `ما عندنا رحلات جاهزة${inCity} حاليًا. قل لي كم يوم وأرتب لك خطة.`, cards: [] };
    }
    const free = asksPrice ? 'الرحلات الجاهزة مجانية: برنامج تضيفه لرحلاتك، والحجوزات عليك.\n' : '';
    return {
      text: `${free}هذي رحلات جاهزة${inCity}، اضغط على أي وحدة وشوف برنامجها:`,
      cards: wanted.slice(0, MAX_CARDS),
    };
  }

  if (guideAsk === 'apply') {
    return {
      text: 'حياك. سجّل معنا وفريقنا يراجع طلبك، وإذا انقبل يظهر ملفك للمسافرين ويراسلونك من التطبيق.',
      cards: [],
      guideApply: true,
    };
  }
  // The database lists guides to signed-in users only, so a guest is asked to sign up only when there may be some.
  if (!userId) {
    const any = await hasApprovedGuides();
    if (any === false) return { text: 'ما فيه مرشدين للحين. نضيف كل مرشد بعد ما نراجع طلبه.', cards: [] };
    if (any) return { text: 'عندنا مرشدين معتمدين، وقائمتهم تطلع للمسجّلين.', cards: [], needsAccount: true };
    return { text: 'قائمة المرشدين تطلع للمسجّلين بس، ويمكن ما فيه أحد للحين. نضيف كل مرشد بعد ما نراجع طلبه.', cards: [], needsAccount: true };
  }
  const rows = await cached<TourGuideRow>(`guides:${userId}`, () => loadApprovedGuides());
  const wanted = rows.filter(
    (g) => (!city || g.destination_id === city.id) && matchesFilters(filters, ...g.languages, ...g.specialties, g.full_name)
  );
  if (wanted.length === 0) {
    return filters.length > 0 ? null : { text: `ما عندنا مرشدين معتمدين${inCity} حاليًا.`, cards: [] };
  }
  const next =
    guideAsk === 'booking' ? 'اضغط على اللي يناسبك وراسله من ملفه، وتتفقون على اليوم والسعر'
    : guideAsk === 'price' ? 'والسعر تحت كل اسم. اضغط على اللي يناسبك وراسله من ملفه'
    : 'اضغط على أي واحد وشوف ملفه';
  return {
    text: `هذولا المرشدين المعتمدين${inCity}، ${next}:`,
    cards: wanted.slice(0, MAX_CARDS).map((g) => ({
      kind: 'tour_guide',
      id: g.id,
      title: g.full_name,
      subtitle: join(
        guideAsk === 'price' ? guidePrice(g.price_label) || 'السعر بالسؤال' : 'مرشد سياحي',
        !(city && guideAsk === 'price') && cityName(g.destination_id),
        g.languages.slice(0, 2).join('، ')
      ),
      imageUrl: g.photo_url,
    })),
  };
}
