import type { Destination } from '../data/destinations';
import type { GuideCard } from '../types';
import { haversineDistanceKm } from './geo';
import { FILLER_WORDS, findAskedCity, sameWord, tokenize } from './guideSearch';

const RIYADH = { latitude: 24.7136, longitude: 46.6753 };
const MAX_CARDS = 4;

const card = (d: Destination): GuideCard => ({
  kind: 'destination',
  id: d.id,
  title: d.name,
  subtitle: d.tagline,
  imageUrl: null,
  destinationId: d.id,
});

// The words a question about where to travel is made of. Any other word, like
// a restaurant or a flight, makes it a question this can't answer.
const GO_WORDS = [
  'وجهه', 'وجهات', 'مدينه', 'مدن', 'ديره', 'سفر', 'سفره', 'سفرتي', 'سفرتنا', 'اسافر', 'نسافر', 'تسافر', 'سافر', 'اجازه', 'اجازتي', 'عطله',
];
const PLACE_WORDS = ['مكان', 'اماكن', 'اروح', 'نروح', 'رحله', 'رحلات', 'طلعه', 'نطلع', 'اطلع', 'شي'];
const OTHER_WORDS = [
  'مع', 'الي', 'ل', 'انا', 'احنا', 'انصحني', 'تنصحني', 'تنصحنا', 'يناسب', 'تناسب', 'يناسبني', 'تناسبني', 'مناسب', 'مناسبه', 'داخل', 'السعوديه', 'المملكه',
  'تكون', 'يكون', 'كيف', 'سياحي', 'سياحيه', 'بسياره', 'السياره', 'ويكند', 'اللي', 'عطنا', 'قليله', 'محدوده', 'بسيطه', 'علي', 'قد', 'ريال', 'الف',
];
const FAMILY = /^[وفبلك]?(?:ال|لل)?(?:عا[ئي]+ل|عوا[ئي]+ل|عيال|اطفال|اهل)/;
const BUDGET = /^[وفبلك]?(?:ال|لل)?(?:ميزاني|رخيص|ارخص|توفير|[اني]وفر)/;
const NEAR = /^(?:ال)?(?:قريب|اقرب)/;

/** سند needs an account, but a guest who only asks where to travel is answered
 * from our own cities. Null for any other question. */
export function answerForGuest(
  question: string,
  earlierQuestions: string[],
  destinations: Destination[]
): { text: string; cards: GuideCard[] } | null {
  const words = tokenize(question);
  const says = (list: string[]) => words.some((w) => list.some((t) => sameWord(w, t)));
  // "قريب من الرياض", and not "قريب بالرياض".
  const riyadh = words.findIndex((w, i) => sameWord(w, 'الرياض') && !w.startsWith('ب') && [1, 2].some((back) => NEAR.test(words[i - back] ?? '')));
  const general = words.every(
    (w, i) =>
      i === riyadh ||
      FILLER_WORDS.has(w) ||
      /^\d+$/.test(w) ||
      [FAMILY, BUDGET, NEAR].some((kind) => kind.test(w)) ||
      [...GO_WORDS, ...PLACE_WORDS, ...OTHER_WORDS].some((t) => sameWord(w, t))
  );
  if (!general || !says([...GO_WORDS, ...PLACE_WORDS])) return null;
  // "أماكن للعوائل" after a question about جدة is about جدة.
  if (riyadh < 0 && !says(GO_WORDS) && earlierQuestions.some((q) => findAskedCity(tokenize(q), destinations))) return null;

  const inSaudi = destinations.filter((d) => d.country === 'السعودية');
  if (riyadh >= 0) {
    const away = (d: Destination) =>
      d.latitude != null && d.longitude != null
        ? haversineDistanceKm(RIYADH, { latitude: d.latitude, longitude: d.longitude })
        : Infinity;
    const near = inSaudi.filter((d) => away(d) > 100).sort((a, b) => away(a) - away(b)).slice(0, MAX_CARDS);
    return near.length === 0 ? null : { text: 'هذي أقرب الوجهات عندنا للرياض، الأقرب أول:', cards: near.map(card) };
  }
  if (words.some((w) => BUDGET.test(w)) && inSaudi.length > 0) {
    return {
      text: 'ابدأ بوجهة داخل السعودية: توفّر التأشيرة، وكثير منها تقدر توصلها بسيارتك. وإذا أنشأت رحلة، صفحة الميزانية تقسم المصاريف بينكم.',
      cards: inSaudi.slice(0, MAX_CARDS).map(card),
    };
  }
  if (words.some((w) => FAMILY.test(w))) {
    const family = destinations.filter((d) => d.interests.includes('عائلي')).slice(0, MAX_CARDS);
    return family.length === 0 ? null : { text: 'هذي الوجهات تناسب العائلة:', cards: family.map(card) };
  }
  return null;
}
