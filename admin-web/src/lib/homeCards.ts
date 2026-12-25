// The cards at the top of the app's Home. The app keeps the same keys and
// occasion dates and words in src/lib/homeCards.ts and src/lib/occasions.ts: change both together.

export type HomeCardKey =
  | 'new-year'
  | 'ramadan'
  | 'eid-fitr'
  | 'eid-adha'
  | 'founding-day'
  | 'national-day'
  | 'year-wrapped'
  | 'birthday'
  | 'trip-return';

export type HomeCard = {
  key: HomeCardKey;
  enabled: boolean;
  lead_days: number;
  lasts_days: number;
  hide_days: number | null;
  // The next two are missing until 0092_release_103.sql is run.
  /** The real first day, when it differs from the calendar below. Used for the nearest occurrence only. */
  start_on?: string | null;
  texts?: Partial<Texts>;
};

export const MAX_LEAD_DAYS = 60;
export const MAX_LASTS_DAYS = 31;
/** How far `start_on` may be from the calendar's date. Further than this it is ignored. */
export const MAX_START_SHIFT_DAYS = 30;

const RAMADAN = ['2027-02-08', '2028-01-28', '2029-01-16', '2030-01-05', '2030-12-26', '2031-12-16', '2032-12-04', '2033-11-23', '2034-11-12', '2035-11-01'];
const EID_FITR = ['2027-03-09', '2028-02-26', '2029-02-14', '2030-02-04', '2031-01-24', '2032-01-14', '2033-01-03', '2033-12-23', '2034-12-12', '2035-12-01'];
const EID_ADHA = ['2027-05-16', '2028-05-05', '2029-04-24', '2030-04-13', '2031-04-02', '2032-03-22', '2033-03-12', '2034-03-01', '2035-02-19'];

const everyYear = (monthDay: string) => (year: number) => [`${year}-${monthDay}`];

export const CARDS: { key: HomeCardKey; title: string; desc: string; starts?: (year: number) => string[] }[] = [
  { key: 'new-year', title: 'السنة الجديدة', desc: 'عد تنازلي للسنة الجديدة، ثم تهنئة في أول يوم', starts: everyYear('01-01') },
  { key: 'year-wrapped', title: 'سنتك في السفر', desc: 'ملخص رحلات السنة، يطلع للي سافر فيها بس', starts: everyYear('01-01') },
  { key: 'ramadan', title: 'رمضان', desc: 'عد تنازلي لرمضان، ثم تهنئة من أول يوم', starts: () => RAMADAN },
  { key: 'founding-day', title: 'يوم التأسيس', desc: 'عد تنازلي ليوم 22 فبراير، ثم تهنئة في يومها. كلماتك تطلع للسعوديين، وغيرهم يشوفون نص يناسب الزائر', starts: everyYear('02-22') },
  { key: 'eid-fitr', title: 'عيد الفطر', desc: 'عد تنازلي للعيد، ثم تهنئة من أول يوم', starts: () => EID_FITR },
  { key: 'eid-adha', title: 'عيد الأضحى', desc: 'عد تنازلي للعيد، ثم تهنئة من أول يوم', starts: () => EID_ADHA },
  { key: 'national-day', title: 'اليوم الوطني', desc: 'عد تنازلي ليوم 23 سبتمبر، ثم تهنئة في يومها. كلماتك تطلع للسعوديين، وغيرهم يشوفون نص يناسب الزائر', starts: everyYear('09-23') },
  { key: 'birthday', title: 'عيد ميلاد المستخدم', desc: 'يطلع له في يوم ميلاده بس' },
  { key: 'trip-return', title: 'كيف كانت رحلتك؟', desc: 'يطلع بعد ما تخلص رحلته' },
];

/** The words the dashboard can change, by where the app shows them. */
export type TextKey =
  | 'beforeTitle'
  | 'beforeHeadline'
  | 'beforeBody'
  | 'duringTitle'
  | 'duringSubtitle'
  | 'duringHeadline'
  | 'duringBody';

export type Texts = Record<TextKey, string>;

export type Occasion = {
  /** Used in «باقي 5 أيام على …». */
  name: (start: string) => string;
  /** The first day is confirmed by moon sighting, so its date can be corrected. */
  sighting: boolean;
  /** The app's own words. Same text as DEFINITIONS in src/lib/occasions.ts: change both together. */
  texts: Texts;
};

export const OCCASIONS: Partial<Record<HomeCardKey, Occasion>> = {
  'new-year': {
    name: (start) => start.slice(0, 4),
    sighting: false,
    texts: {
      beforeTitle: 'السنة الجديدة قربت',
      beforeHeadline: 'ابدأ السنة وأنت مسافر',
      beforeBody: 'خطط من الحين، وعِش أول ليلة في السنة في مكان ما تنساه.',
      duringTitle: 'سنة جديدة سعيدة',
      duringSubtitle: 'كل عام وأنت بخير',
      duringHeadline: 'كل عام وأنت بخير',
      duringBody: 'سنة جديدة ووجهات جديدة. وش أول رحلة لك هالسنة؟',
    },
  },
  ramadan: {
    name: () => 'رمضان',
    sighting: true,
    texts: {
      beforeTitle: 'رمضان قرّب',
      beforeHeadline: 'اللهم بلّغنا رمضان',
      beforeBody: 'رتب أيامك من الحين، سواء عمرة أو فطور مع الأهل في مدينة ثانية.',
      duringTitle: 'رمضان كريم',
      duringSubtitle: 'مبارك عليكم الشهر',
      duringHeadline: 'مبارك عليكم الشهر',
      duringBody: 'ليالي رمضان لها جو ثاني. شف وين تفطر وتتسحر هالسنة.',
    },
  },
  'eid-fitr': {
    name: () => 'عيد الفطر',
    sighting: true,
    texts: {
      beforeTitle: 'عيد الفطر قرّب',
      beforeHeadline: 'جهّز ثوبك وشماغك',
      beforeBody: 'العيد أحلى مع اللي تحبهم. خطط رحلتك من الحين قبل الزحمة.',
      duringTitle: 'عيدكم مبارك',
      duringSubtitle: 'كل عام وأنتم بخير',
      duringHeadline: 'عيدكم مبارك',
      duringBody: 'تقبل الله طاعتكم. باقي من الإجازة وقت لطلعة حلوة.',
    },
  },
  'eid-adha': {
    name: () => 'عيد الأضحى',
    sighting: true,
    texts: {
      beforeTitle: 'عيد الأضحى قرّب',
      beforeHeadline: 'إجازة العيد تستاهل رحلة',
      beforeBody: 'اجمع أهلك وربعك، وخطط رحلتك من الحين قبل الزحمة.',
      duringTitle: 'عيدكم مبارك',
      duringSubtitle: 'أضحى مبارك وكل عام وأنتم بخير',
      duringHeadline: 'أضحى مبارك',
      duringBody: 'تقبل الله منا ومنكم. باقي من الإجازة وقت لطلعة حلوة.',
    },
  },
  'founding-day': {
    name: () => 'يوم التأسيس',
    sighting: false,
    texts: {
      beforeTitle: 'يوم التأسيس قرّب',
      beforeHeadline: 'ارجع لأول الحكاية',
      beforeBody: 'من الدرعية بدت القصة. خطط زيارة تعيشك أجواء زمان.',
      duringTitle: 'يوم التأسيس',
      duringSubtitle: 'كل عام ووطننا بخير',
      duringHeadline: 'يوم بدينا',
      duringBody: 'كل عام ووطننا بخير. عيش اليوم في مكان يحكي تاريخنا.',
    },
  },
  'national-day': {
    name: () => 'اليوم الوطني',
    sighting: false,
    texts: {
      beforeTitle: 'اليوم الوطني قرّب',
      beforeHeadline: 'احتفل بالوطن في وجهة جديدة',
      beforeBody: 'من الجبل للبحر، اختر مكان في السعودية وخطط له من الحين.',
      duringTitle: 'اليوم الوطني السعودي',
      duringSubtitle: 'كل عام ووطننا بخير',
      duringHeadline: 'دام عزك يا وطن',
      duringBody: 'كل عام ووطننا بخير. اطلع واحتفل مع الناس.',
    },
  },
};

export type TextField = { key: TextKey; label: string; max: number };

const TITLE = 'عنوان البطاقة في الرئيسية';
const HEADLINE = 'العنوان داخل الصفحة';
const BODY = 'النص داخل الصفحة';

export const TEXT_GROUPS: { title: string; when: 'before' | 'during'; fields: TextField[] }[] = [
  {
    title: 'قبل المناسبة',
    when: 'before',
    fields: [
      { key: 'beforeTitle', label: TITLE, max: 40 },
      { key: 'beforeHeadline', label: HEADLINE, max: 50 },
      { key: 'beforeBody', label: BODY, max: 160 },
    ],
  },
  {
    title: 'في المناسبة',
    when: 'during',
    fields: [
      { key: 'duringTitle', label: TITLE, max: 40 },
      { key: 'duringSubtitle', label: 'السطر الثاني في البطاقة', max: 60 },
      { key: 'duringHeadline', label: HEADLINE, max: 50 },
      { key: 'duringBody', label: BODY, max: 160 },
    ],
  },
];

/** Only the words that differ from the app's own. Empty means the app's own. */
export function changedTexts(texts: Partial<Texts>, own: Texts): Partial<Texts> {
  const changed: Partial<Texts> = {};
  for (const key of Object.keys(own) as TextKey[]) {
    const text = texts[key]?.trim();
    if (text && text !== own[key]) changed[key] = text;
  }
  return changed;
}

export const HIDE_CHOICES: { value: number | null; label: string }[] = [
  { value: 0, label: 'أول ما يفتح التطبيق من جديد' },
  { value: 1, label: 'اليوم اللي بعده' },
  { value: 3, label: 'بعد 3 أيام' },
  { value: 7, label: 'بعد أسبوع' },
  { value: null, label: 'ما ترجع' },
];

/** `days` after `iso`, as YYYY-MM-DD. */
export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(iso) + days * 86400000).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
}

/** The first and last day of the card's current or next showing. */
export function nextShowing(
  starts: (year: number) => string[],
  card: Pick<HomeCard, 'lead_days' | 'lasts_days' | 'start_on'>,
  today: string
): { calendarStart: string; start: string; from: string; to: string } | null {
  const year = Number(today.slice(0, 4));
  const { start_on: moved } = card;
  const next = [...new Set([year, year + 1].flatMap(starts))]
    .map((calendarStart) => ({
      calendarStart,
      start: moved && Math.abs(daysBetween(calendarStart, moved)) <= MAX_START_SHIFT_DAYS ? moved : calendarStart,
    }))
    .sort((a, b) => a.start.localeCompare(b.start))
    .find(({ start }) => addDays(start, card.lasts_days - 1) >= today);
  return next ? { ...next, from: addDays(next.start, -card.lead_days), to: addDays(next.start, card.lasts_days - 1) } : null;
}
