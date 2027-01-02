import { PLACE_TYPE_LABELS, type Place, type PlaceType } from '../data/places';
import type { Destination } from '../data/destinations';
import { ASKED_CITIES } from '../data/askedCities';
import type { ChatMessage } from '../types';
import { foldArabic } from './arabic';
import { englishCityNames } from './search';

// Answers سند's simple "show me places" questions from the app's own places:
// instant, free, and available to guests. Anything it doesn't fully understand
// is left to the guide-chat function.

const MAX_CARDS = 5;
// Fewer than this isn't much of a list, so guide-chat is asked as well.
const ENOUGH_CARDS = 3;

const TYPE_WORDS: Partial<Record<PlaceType, string[]>> = {
  food: ['مطعم', 'مطاعم', 'اكل', 'غدا', 'غداء', 'عشا', 'عشاء', 'فطور', 'اتغدي', 'نتغدي', 'اتعشي', 'نتعشي', 'جوعان', 'جوعانين', 'restaurant', 'restaurants', 'food'],
  cafe: ['كافيه', 'كافيهات', 'كوفي', 'كوفيات', 'قهوه', 'قهاوي', 'مقهي', 'مقاهي', 'اتقهوي', 'نتقهوي', 'cafe', 'cafes', 'coffee'],
  hotels: ['فندق', 'فنادق', 'سكن', 'منتجع', 'منتجعات', 'اسكن', 'نسكن', 'انام', 'ننام', 'hotel', 'hotels'],
  shopping: ['تسوق', 'مول', 'مولات', 'سوق', 'اسواق', 'mall', 'malls'],
  nature: ['طبيعه', 'طبيعيه', 'مناظر'],
  landmarks: ['معلم', 'معالم', 'اثار', 'متحف', 'متاحف', 'اثريه', 'تاريخيه'],
  experiences: ['تجربه', 'تجارب'],
};

/** What people ask for by a narrower word than our types: a museum isn't any landmark. */
type Kind = { words: string[]; many: string; one: string; types: PlaceType[]; describedAs: string[] };
const KINDS: Kind[] = [
  { words: ['متحف', 'متاحف'], many: 'متاحف', one: 'متحف واحد', types: ['landmarks', 'experiences'], describedAs: ['museum', 'museums'] },
  { words: ['سوق', 'اسواق'], many: 'أسواق', one: 'سوق واحد', types: ['shopping'], describedAs: ['souq', 'souk'] },
  { words: ['مول', 'مولات', 'mall', 'malls'], many: 'مولات', one: 'مول واحد', types: ['shopping'], describedAs: ['مجمع'] },
];

const ANY_PLACE_WORDS = ['مكان', 'اماكن'];
const TOURIST_WORDS = ['سياحي', 'سياحيه'];

// "وش أسوي في العلا؟" and "وين نروح بجدة؟" ask for places to visit.
const VISIT_WORDS = ['اسوي', 'نسوي', 'اشوف', 'نشوف', 'اروح', 'نروح', 'ازور', 'نزور', 'اتمشي', 'نتمشي', 'اطلع', 'نطلع', 'تنزار', 'ينزار'];
const WHAT_WORDS = ['وش', 'ايش', 'شنو', 'شو'];
const ASKING_WORDS = [...WHAT_WORDS, 'وين', 'فين', 'اين'];
const SIGHT_TYPES: PlaceType[] = ['landmarks', 'nature', 'experiences'];

// The types whose label doesn't name a list of places.
const LIST_NAMES: Partial<Record<PlaceType, string>> = { shopping: 'أماكن تسوّق', nature: 'أماكن طبيعية' };

// Words that don't change what is being asked for.
const FILLER_WORDS = new Set([
  'ابي', 'ابغي', 'ابغا', 'ابا', 'اريد', 'عطني', 'اعطني', 'وريني', 'ورني', 'دور', 'لي', 'لنا', 'اقترح', 'علي',
  'وش', 'ايش', 'شنو', 'ما', 'هي', 'هو', 'في', 'فيه', 'ب', 'من', 'عن', 'وين', 'اين', 'يا', 'سند', 'لو', 'سمحت',
  'افضل', 'احسن', 'اشهر', 'اهم', 'ابرز', 'حلو', 'حلوه', 'زين', 'زينه', 'بس', 'ودي', 'حاب', 'حابه', 'بغيت', 'هل',
  'شو', 'فين', 'ايه', 'اكو', 'اعطيني', 'تكفي', 'شكرا', 'عندكم', 'عندك', 'فيها', 'يمدي', 'اقدر', 'نقدر', 'ممكن', 'الاشياء', 'اللي', 'الي',
  'طيب', 'بعد', 'كمان', 'برضو', 'ياسند',
  'in', 'the', 'best', 'me', 'show',
]);
/** "وفيه مولات؟" carries on from the answer before it: "و" changes nothing in a word that says nothing. */
export const isFiller = (word: string) => FILLER_WORDS.has(word) || (word.startsWith('و') && FILLER_WORDS.has(word.slice(1)));

// The ways people often write our cities.
const CITY_SPELLINGS: Record<string, string[]> = {
  الرياض: ['الرياظ', 'الرياص', 'الريض', 'الريظ'],
  العلا: ['العلى'],
  ماربيا: ['مربيا', 'ماربيلا'],
};
// «اقترح علي» and "علاء" aren't العلا. «العلى» is, with its article: folded, both end in "علي".
// "هند" is someone's name, and الهند is the country.
const NOT_A_CITY = /^[وفبلك]?(?:علي|علاء|هند)$/;
const cityNames = (name: string) => [name, ...(CITY_SPELLINGS[name] ?? []), ...englishCityNames(name)];

export function tokenize(text: string): string[] {
  return foldArabic(text)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function dropArticle(word: string): string {
  // "العلاء" is "العلا", and "عشاء" is "عشا".
  const plain = word.length > 3 ? word.replace(/ء$/, '') : word;
  return plain.length > 3 && plain.startsWith('ال') ? plain.slice(2) : plain;
}

// "بالعلا", "للرياض" and "وجدة" all name a city with letters attached to it.
function wordForms(word: string): string[] {
  const forms = [word];
  if (word.startsWith('لل') && word.length > 4) forms.push(word.slice(2));
  if (/^[وفبلك]/.test(word) && word.length > 3) forms.push(word.slice(1));
  return forms.map(dropArticle);
}

// "مداين صالح" is how most people write "مدائن صالح".
const oneSeat = (word: string) => word.replace(/ئ/g, 'ي');

export function sameWord(typed: string, target: string): boolean {
  return wordForms(oneSeat(typed)).includes(dropArticle(oneSeat(target)));
}

function findPhrase(words: string[], phrase: string[]): number {
  if (phrase.length === 0) return -1;
  for (let i = 0; i + phrase.length <= words.length; i += 1) {
    if (phrase.every((target, j) => sameWord(words[i + j], target))) return i;
  }
  return -1;
}

function withoutCityName(words: string[], city: string): string[] | null {
  const readable = words.map((w) => (NOT_A_CITY.test(w) ? '' : w));
  for (const name of cityNames(city)) {
    const phrase = tokenize(name);
    const at = findPhrase(readable, phrase);
    if (at >= 0) return [...words.slice(0, at), ...words.slice(at + phrase.length)];
  }
  return null;
}

function findDestination(words: string[], destinations: Destination[]) {
  for (const destination of destinations) {
    const rest = withoutCityName(words, destination.name);
    if (rest) return { destination, rest };
  }
  return null;
}

/** The city a question names, whether or not the app has it. */
export function findAskedCity(words: string[], destinations: Destination[]) {
  const own = findDestination(words, destinations);
  if (own) return { id: own.destination.id as string | null, name: own.destination.name, rest: own.rest };
  for (const name of ASKED_CITIES) {
    const rest = withoutCityName(words, name);
    if (rest) return { id: null, name, rest };
  }
  return null;
}

/** The city of the last question that named one: undefined when none did, null when it isn't in the app. */
function cityBefore(earlierQuestions: string[], destinations: Destination[]): Destination | null | undefined {
  for (let i = earlierQuestions.length - 1; i >= 0; i -= 1) {
    const asked = findAskedCity(tokenize(earlierQuestions[i]), destinations);
    if (asked) return destinations.find((d) => d.id === asked.id) ?? null;
  }
  return undefined;
}

/** The app's city that one of the texts names, looking at them in order. */
export function cityAskedAbout(texts: string[], destinations: Destination[]): string | null {
  for (const text of texts) {
    const asked = findAskedCity(tokenize(text), destinations);
    if (asked) return asked.name;
  }
  return null;
}

// «الحجر الأسود» and «حجر إسماعيل» are at the Kaaba, not in العلا.
const KAABA_WORD = /^[وفبلك]?(?:ال|لل)?(?:اسو+د|اسعد|اسماع.*|كعب.*|حرم|طواف|مطاف|[اني]طوف|حطيم|ركن|عمره|[اني]عتمر|مكه|زمزم)$/;
const aboutKaaba = (words: string[]) => words.some((w) => KAABA_WORD.test(w));
const isHijr = (name: string[]) => name.length === 1 && sameWord(name[0], 'حجر');

/** What a plan calls a place: "الحِجر" for "الحجر (مدائن صالح)", and "البلدة القديمة" for "البلدة القديمة بالعلا". */
function shortNames(place: Place, city: string): string[][] {
  const names = place.name.split(/[()]/).map((part) => tokenize(part));
  const withoutCity = names
    .filter((words) => words.length > 2 && [city, `ب${city}`].some((c) => sameWord(words[words.length - 1], tokenize(c)[0])))
    .map((words) => words.slice(0, -1));
  return [...names, ...withoutCity].filter((words) => words.length > 0);
}

/** Finds the place of ours each line of a plan is about, among its city's places.
 * The longest name wins, so "سوق الطباخة" isn't "السوق". */
export function planPlaceFinder(plan: ChatMessage, destinations: Destination[], places: Place[]): (line: string) => Place | null {
  const name = plan.planCity ?? cityAskedAbout([plan.text], destinations);
  const city = destinations.find((d) => d.name === name);
  if (!city) return () => null;
  const all = [plan.text, ...(plan.planDays ?? []).flatMap((day) => [day.label, ...day.activities])];
  const kaaba = aboutKaaba(all.flatMap(tokenize));
  const named = places
    .filter((p) => p.destinationId === city.id)
    .flatMap((place) => shortNames(place, city.name).map((phrase) => ({ place, phrase })))
    .filter(({ phrase }) => !(kaaba && isHijr(phrase)))
    .sort((x, y) => y.phrase.length - x.phrase.length);
  return (line) => {
    const words = tokenize(line);
    return named.find(({ phrase }) => findPhrase(words, phrase) >= 0)?.place ?? null;
  };
}

function findTypes(words: string[]): PlaceType[] {
  return (Object.keys(TYPE_WORDS) as PlaceType[]).filter((type) =>
    words.some((w) => TYPE_WORDS[type]!.some((t) => sameWord(w, t)))
  );
}

function asksForAnyPlace(words: string[]): boolean {
  return words.some((w) => ANY_PLACE_WORDS.some((t) => sameWord(w, t)));
}

function onlyPlaceWords(words: string[], types: PlaceType[]): boolean {
  const understood = [...ANY_PLACE_WORDS, ...types.flatMap((type) => TYPE_WORDS[type]!)];
  return words.every((w) => understood.some((t) => sameWord(w, t)));
}

/** Whether a place is one of those: by its name, or by how its description opens ("متحف فن رقمي",
 * "اليوم متحف", "من أكبر مولات جدة"). One that only is near a market isn't one. */
function isKind(place: Place, kind: Kind): boolean {
  if (!kind.types.includes(place.type)) return false;
  const says = (word: string | undefined) => !!word && [...kind.words, ...kind.describedAs].includes(dropArticle(word));
  if (tokenize(place.name).some(says)) return true;
  return place.description.split(/[.،:؛\n]/).some((part) => {
    const [first, second, third] = tokenize(part);
    return says(first) || (first === 'اليوم' && says(second)) || (first === 'من' && says(third));
  });
}

// Too many places have these in their name to be found by them.
const COMMON_NAME_WORDS = ['رحله', 'رحلات', 'البلده', 'المدينه', 'القديمه', 'مركز', 'حديقه', 'ساحه', 'شارع', 'المملكه', 'السعوديه'];

/** "البوليفارد" for "بوليفارد رياض سيتي". One or two of ours by that name, or none. */
function placesByPartOfName(name: string[], places: Place[]): Place[] {
  const generic = [...COMMON_NAME_WORDS, ...ANY_PLACE_WORDS, ...TOURIST_WORDS, ...VISIT_WORDS, ...Object.values(TYPE_WORDS).flat()];
  // "المتحف الوطني" names one museum, though "متحف" alone is any.
  const own = name.filter((w) => !generic.some((g) => sameWord(w, g)));
  if (own.length === 0) return [];
  // "تيم لاب" is two short words, so they have to be how the name starts.
  const short = own.some((w) => dropArticle(w).length < 4);
  if (short && (name.length < 2 || name.join('').length < 6)) return [];
  const found = places.filter((p) => {
    const words = tokenize(p.name);
    return words.some((_, i) => (i === 0 || !short) && name.every((w, j) => i + j < words.length && sameWord(w, words[i + j])));
  });
  return found.length <= 2 ? found : [];
}

function byRating(a: Place, b: Place): number {
  return b.rating - a.rating;
}

export type GuideSearchResult = {
  /** The whole answer, or only places worth showing next to guide-chat's. */
  complete: boolean;
  text: string;
  placeIds: string[];
};

// Names of one word that mean nothing else. Any other, like "مرايا" or "الحجر", is a word people use every day.
const OWN_WORDS = ['دادان'];
const isEverydayWord = (name: string[]) => name.length === 1 && !OWN_WORDS.includes(name[0]);

/** Our places the question names among other words: "متى يفتح جبل الفيل". What
 * was asked still needs an answer, and the place's card goes beside it. */
function placesMentioned(words: string[], kaaba: boolean, destinations: Destination[], places: Place[]): GuideSearchResult | null {
  const mentioned = places.filter((p) =>
    p.name.split(/[()]/).some((alias) => {
      const name = tokenize(alias);
      if (kaaba && isHijr(name)) return false;
      // "مرايا" is ours beside the name of its city: "أبي مرايا للسيارة" isn't about it.
      const city = destinations.find((d) => d.id === p.destinationId);
      if (isEverydayWord(name) && !(city && withoutCityName(words, city.name))) return false;
      // A place called after its city would come up in every question about it.
      return name.join('').length >= 4 && !!(findDestination(name, destinations)?.rest ?? name).length && findPhrase(words, name) >= 0;
    })
  );
  if (mentioned.length === 0) return null;
  const shown = [...mentioned].sort(byRating).slice(0, MAX_CARDS);
  return {
    complete: false,
    text: shown.map((p) => p.description || p.name).join('\n\n'),
    placeIds: shown.map((p) => p.id),
  };
}

// What people ask of a place that only its description tells: "وين أودي عيالي بجدة؟", "أماكن مجانية بالرياض".
const NEEDS = [
  { asked: /^[وفبل]?(?:ال|لل)?(?:طفل|اطفال|عيال|بزران|ورعان|رضيع|ولدي|اولادي|بنتي|بناتي|عا[ئي]+ل|عوا[ئي]+ل|اهل(?:ي|نا)?$)/, described: /عائل|عوائل|عوايل|اطفال/ },
  { asked: /^(?:مجان|ببلاش$|بلاش$)/, described: /مجان/ },
];
const OUTING_WORDS = [
  ...ANY_PLACE_WORDS, ...VISIT_WORDS, 'اودي', 'نودي', 'اوديهم', 'نوديهم', 'اطلعهم', 'نطلعهم', 'يناسب', 'تناسب', 'يناسبهم', 'يناسبها', 'يناسبه', 'مناسب', 'مناسبه',
  'العاب', 'ملاهي', 'ترفيه', 'نشاط', 'نشاطات', 'انشطه', 'فعاليات', 'طلعه', 'طلعات', 'رتب', 'رتبي', 'برنامج', 'جدول', 'خطه', 'ببلاش',
];

/** Our places that say they suit what was asked for, in the city the question names. They only
 * stand beside guide-chat's answer: a place that doesn't mention children may suit them too. */
function placesSuiting(words: string[], destinations: Destination[], places: Place[]): GuideSearchResult | null {
  const needs = NEEDS.filter((need) => words.some((w) => need.asked.test(w)));
  const city = findDestination(words, destinations)?.destination;
  if (needs.length === 0 || !city || !words.some((w) => OUTING_WORDS.some((t) => sameWord(w, t)))) return null;
  // "مطعم يناسب العوائل" isn't answered by a park.
  if (findTypes(words).some((type) => !SIGHT_TYPES.includes(type))) return null;
  const suiting = places
    .filter((p) => p.destinationId === city.id && [...SIGHT_TYPES, 'shopping'].includes(p.type))
    .filter((p) => needs.every((need) => need.described.test(foldArabic(p.description))))
    .sort(byRating)
    .slice(0, MAX_CARDS);
  if (suiting.length === 0) return null;
  return {
    complete: false,
    text: suiting.map((p) => `${p.name}: ${p.description}`).join('\n\n'),
    placeIds: suiting.map((p) => p.id),
  };
}

// What people want to do, and how a place's description says it can be done there.
const ACTIVITIES = [
  { asked: /^غروب$/, described: /غروب/, label: 'للغروب' },
  { asked: /^(?:شاط[ئي]|شواط[ئي]|سباحه|اسبح|نسبح|beach|beaches)$/, described: /شاط[ئي]|شواط[ئي]|سباحه/, label: 'على الشاطئ' },
  { asked: /^(?:بحر|كورنيش|ساحل|sea)$/, described: /شاط[ئي]|شواط[ئي]|كورنيش|واجهه بحريه|(?:علي|فوق|قدام|جنب) البحر/, label: 'على البحر' },
  { asked: /^(?:[اني]?غوص|غطس|سنوركل|سنوركلينج|diving|snorkeling)$/, described: /غوص|غطس|سنوركل/, label: 'للغوص' },
  { asked: /^(?:نجوم|نجم)$/, described: /نجوم/, label: 'لمشاهدة النجوم' },
  { asked: /^(?:هايك|هايكنج|هايكنق|هايكينج|هايكينق|تسلق|[اني]تسلق|hiking|hike)$/, described: /هايك|تسلق|مسار/, label: 'للهايكنج' },
  { asked: /^(?:مغامره|مغامرات|adventure)$/, described: /مغامر/, label: 'للمغامرة' },
  { asked: /^(?:تصوير|اصور|نصور)$/, described: /تصوير/, label: 'للتصوير' },
  { asked: /^(?:منطاد|مناطيد|بالون|balloon)$/, described: /منطاد/, label: 'لركوب المنطاد' },
  { asked: /^(?:تخييم|مخيم|مخيمات|[اني]خيم|كشته|كشتات|camping)$/, described: /تخييم|مخيم|كشت/, label: 'للتخييم' },
  { asked: /^(?:خيل|خيول)$/, described: /خيل|خيول/, label: 'لركوب الخيل' },
];
const ACTIVITY_FILLER = ['ركوب', 'اركب', 'نركب', 'مشاهده', 'تامل', 'اجرب', 'نجرب', 'جلسه', 'نجلس', 'اجلس', 'شي', 'عليه', 'وفيه', 'انشطه', 'نشاط', 'مناسب', 'مناسبه', 'يصلح', 'تصلح'];

/** "وين أشوف الغروب؟" and "أماكن تصوير بالعلا": our places that say so themselves. A word more, like a
 * price or a time, asks for something a list doesn't answer. */
function placesForActivity(words: string[], earlierQuestions: string[], destinations: Destination[], places: Place[]): GuideSearchResult | null {
  const found = findDestination(words, destinations);
  const rest = (found?.rest ?? words).filter((w) => !isFiller(w) && !ASKING_WORDS.includes(w));
  const activityOf = (word: string) => ACTIVITIES.find((a) => wordForms(word).some((form) => a.asked.test(form)));
  const wanted = ACTIVITIES.filter((a) => rest.some((w) => activityOf(w) === a));
  const around = [...ANY_PLACE_WORDS, ...VISIT_WORDS, ...ACTIVITY_FILLER];
  if (wanted.length === 0 || !rest.every((w) => activityOf(w) || around.some((t) => sameWord(w, t)))) return null;
  const city = found?.destination ?? cityBefore(earlierQuestions, destinations);
  if (city === null) return null;
  const suiting = places
    .filter((p) => (city ? p.destinationId === city.id : destinations.some((d) => d.id === p.destinationId)))
    .filter((p) => SIGHT_TYPES.includes(p.type) && wanted.every((a) => a.described.test(foldArabic(p.description))))
    .sort(byRating);
  if (suiting.length === 0) return null;
  const what = `${wanted.map((a) => a.label).join(' و')} من عندنا${city ? ` في ${city.name}` : ''}`;
  return {
    complete: suiting.length >= ENOUGH_CARDS,
    // Another sentence follows a list too short to be the whole answer.
    text:
      suiting.length >= ENOUGH_CARDS
        ? `هذي أماكن ${what}، اضغط على أي واحد وشوف تفاصيله:`
        : `${suiting.length === 1 ? 'هذا مكان' : 'هذي أماكن'} ${what}.`,
    placeIds: suiting.slice(0, MAX_CARDS).map((p) => p.id),
  };
}

// "العلا ولا أبها؟" wants an opinion, not two lists.
const COMPARING_WORDS = ['ولا', 'فرق', 'الفرق', 'بين', 'قارن', 'مقارنه', 'احسن', 'افضل'];

/** "مطاعم بالرياض وجدة": the same question about each city, with some of both. */
function placesInCities(words: string[], destinations: Destination[], places: Place[]): GuideSearchResult | null {
  const cities: Destination[] = [];
  let rest = words;
  for (let next = findDestination(rest, destinations); next; next = findDestination(rest, destinations)) {
    cities.push(next.destination);
    rest = next.rest.filter((w) => w !== 'و' && w !== 'او');
  }
  if (cities.length < 2 || words.some((w) => COMPARING_WORDS.includes(w))) return null;
  // In the order they were asked about.
  const at = (city: Destination) => words.findIndex((w) => sameWord(w, tokenize(city.name)[0]));
  cities.sort((a, b) => at(a) - at(b));
  const answers = cities.map((city) => findPlaces([...rest, ...tokenize(city.name)], false, [], [city], places));
  if (!answers.every((a) => !!a && a.placeIds.length > 1)) return null;
  const each = Math.max(2, Math.ceil(MAX_CARDS / cities.length));
  return {
    complete: answers.every((a) => a!.complete),
    text: `هذي من عندنا في ${cities.map((c) => c.name).join(' و')}، اضغط على أي واحد وشوف تفاصيله:`,
    placeIds: answers.flatMap((a) => a!.placeIds.slice(0, each)),
  };
}

export function searchAppPlaces(
  question: string,
  earlierQuestions: string[],
  destinations: Destination[],
  places: Place[]
): GuideSearchResult | null {
  const words = tokenize(question);
  // "والحجر؟" right after a question about the Kaaba is still about it.
  const kaaba = aboutKaaba([...words, ...earlierQuestions.slice(-2).flatMap(tokenize)]);
  return (
    placesInCities(words, destinations, places) ??
    findPlaces(words, kaaba, earlierQuestions, destinations, places) ??
    placesForActivity(words, earlierQuestions, destinations, places) ??
    placesMentioned(words, kaaba, destinations, places) ??
    placesSuiting(words, destinations, places)
  );
}

function findPlaces(
  words: string[],
  kaaba: boolean,
  earlierQuestions: string[],
  destinations: Destination[],
  places: Place[]
): GuideSearchResult | null {
  // A place asked for by name: "مدائن صالح" or "وين جبل الفيل".
  const core = words.filter((w) => !isFiller(w));
  if (core.length === 0) return null;
  const withoutCity = (list: string[]) => findDestination(list, destinations)?.rest ?? list;
  const coreName = withoutCity(core);
  // "الحِجر (مدائن صالح)" goes by either name.
  const named = places.filter((p) =>
    p.name.split(/[()]/).some((alias) => {
      const name = withoutCity(tokenize(alias));
      return name.length > 0 && name.length === coreName.length && findPhrase(coreName, name) === 0;
    })
  );
  if (named.length > 0) {
    // "مرايا بجدة" is for mirrors, and "والحجر؟" may still be about the Kaaba.
    const cityId = findDestination(core, destinations)?.destination.id;
    if (isEverydayWord(coreName) && cityId && named.every((p) => p.destinationId !== cityId)) return null;
    if (kaaba && isHijr(coreName)) return null;
    const place = [...named].sort(byRating)[0];
    return { complete: true, text: place.description || place.name, placeIds: [place.id] };
  }

  // "المتحف الوطني بجدة" isn't the one in الرياض.
  const askedCity = findAskedCity(core, destinations);
  const partly = placesByPartOfName(coreName, places).filter((p) => !askedCity || askedCity.id === p.destinationId || !!withoutCityName(tokenize(p.name), askedCity.name));
  if (partly.length > 0) {
    const [place] = partly;
    const text = partly.length === 1 ? place.description || place.name : 'هذي اللي عندنا بهالاسم، اضغط على اللي تقصده:';
    return { complete: true, text, placeIds: partly.map((p) => p.id) };
  }

  const found = findDestination(words, destinations);
  const rest = (found ? found.rest : words).filter((w) => !isFiller(w));

  const toVisit =
    rest.length > 0
      ? rest.every((w) => VISIT_WORDS.includes(w)) && words.some((w) => ASKING_WORDS.includes(w))
      : // "وش في الرياض؟"
        !!found && words.some((w) => WHAT_WORDS.includes(w));
  const tourist = asksForAnyPlace(rest) && rest.some((w) => TOURIST_WORDS.some((t) => sameWord(w, t)));
  const asksSights = toVisit || tourist;
  const types = asksSights ? SIGHT_TYPES : findTypes(rest);
  if (types.length === 0 && !asksForAnyPlace(rest)) return null;

  // "مطاعم رومانسية" or a city the app doesn't have: a list of every
  // restaurant would answer a different question.
  const placeWords = tourist ? rest.filter((w) => !TOURIST_WORDS.some((t) => sameWord(w, t))) : rest;
  if (!toVisit && !onlyPlaceWords(placeWords, types)) return null;

  // "اقترح مطاعم بس" carries on from the last city named, not from one named
  // before it when the last isn't in the app.
  const destination = found?.destination ?? cityBefore(earlierQuestions, destinations);
  if (!destination) return null;
  const { id: destinationId, name: destinationName } = destination;

  // جبل الفيل is saved as nature, and people still call it one of العلا's معالم.
  const wantsNature = rest.some((w) => sameWord(w, 'معالم') || sameWord(w, 'معلم'));
  const inCity = places.filter((p) => p.destinationId === destinationId);

  const kindOf = (w: string) => KINDS.find((kind) => kind.words.some((t) => sameWord(w, t)));
  const kindWords = placeWords.filter((w) => !asksForAnyPlace([w]));
  if (!asksSights && kindWords.length > 0 && kindWords.every(kindOf)) {
    const kinds = KINDS.filter((kind) => kindWords.some((w) => kindOf(w) === kind));
    const ofKind = inCity.filter((p) => kinds.some((kind) => isKind(p, kind))).sort(byRating);
    if (ofKind.length === 0) return null;
    const text =
      ofKind.length === 1
        ? `عندنا ${kinds.find((kind) => isKind(ofKind[0], kind))!.one} في ${destinationName}:`
        : `هذي ${kinds.map((kind) => kind.many).join(' و')} ${destinationName}، اضغط على أي واحد وشوف تفاصيله:`;
    return { complete: true, text, placeIds: ofKind.slice(0, MAX_CARDS).map((p) => p.id) };
  }

  const matches = inCity
    .filter((p) => types.length === 0 || types.includes(p.type) || (wantsNature && p.type === 'nature'))
    .sort(byRating);
  if (matches.length === 0) return null;

  const what = types.length > 0 && !asksSights ? types.map((type) => LIST_NAMES[type] ?? PLACE_TYPE_LABELS[type]).join(' و') : 'أماكن';
  return {
    complete: matches.length >= ENOUGH_CARDS,
    text: `هذي ${what} من عندنا في ${destinationName}، اضغط على أي واحد وشوف تفاصيله:`,
    placeIds: matches.slice(0, MAX_CARDS).map((p) => p.id),
  };
}

export function placesForMessage(message: ChatMessage, places: Place[]): Place[] {
  return (message.placeIds ?? []).flatMap((id) => places.find((p) => p.id === id) ?? []);
}

/** The message with its cards written out, for guide-chat and shared copies. */
export function guideMessageText(message: ChatMessage, places: Place[]): string {
  const names = [
    ...placesForMessage(message, places).map((p) => `- ${p.name}`),
    ...(message.cards ?? []).map((c) => `- ${c.title} (${c.subtitle})`),
  ];
  return names.length > 0 ? `${message.text}\n${names.join('\n')}` : message.text;
}

export type GuideQuestion = {
  /** The same for "افضل مطاعم العلا" and "مطاعم في العلا". */
  key: string;
  question: string;
  destinationId: string | null;
  city: string | null;
  /** A place type, or 'events', 'packages' or 'tour_guides'. */
  placeType: string | null;
};

const MAX_LOGGED_LENGTH = 200;

/**
 * What the dashboard keeps of a question, or null for one that is no use there
 * (a greeting, "أرخص؟") or that may carry someone's details.
 */
export function describeGuideQuestion(
  question: string,
  earlierQuestions: string[],
  destinations: Destination[],
  catalog: { topic: string; city: { id: string | null; name: string } | null } | null = null
): GuideQuestion | null {
  const text = question.trim().replace(/\s+/g, ' ');
  // log_guide_question refuses the same things. Here they don't leave the phone.
  if (text.length > MAX_LOGGED_LENGTH || /@|https?:|www\./i.test(text)) return null;
  if (/[0-9٠-٩۰-۹]{6,}/.test(text.replace(/[\s().+-]/g, ''))) return null;

  const words = tokenize(text);
  const found = findAskedCity(words, destinations);
  let city: { id: string | null; name: string } | null = found ?? catalog?.city ?? null;
  const core = (found ? found.rest : words).filter((w) => !isFiller(w));
  const types = findTypes(core);
  const asksPlaces = types.length > 0 || asksForAnyPlace(core);
  // "اقترح مطاعم بس" is about the city asked about before it. With a word left
  // over ("مطاعم العلا") it may name a city we don't know, so nothing is guessed.
  const carriesOn = asksPlaces && onlyPlaceWords(core, types);
  for (let i = earlierQuestions.length - 1; carriesOn && !city && i >= 0; i -= 1) {
    city = findAskedCity(tokenize(earlierQuestions[i]), destinations);
  }
  if (!city && !asksPlaces && !catalog && core.length <= 2) return null;

  return {
    key: `${core.map(dropArticle).join(' ')}|${city ? city.id ?? foldArabic(city.name) : ''}`,
    question: text,
    destinationId: city?.id ?? null,
    city: city?.name ?? null,
    placeType: catalog?.topic ?? types[0] ?? null,
  };
}

// "Habitas AlUla" and "Our Habitas AlUla" are one hotel, so the full name stays.
function onePerPlace(names: string[]): string[] {
  const all = [...new Set(names)];
  return all.filter((name) => !all.some((other) => other !== name && other.includes(name)));
}

/** The destinations as guide-chat takes them, with the app's places added. */
export function destinationsForGuide(destinations: Destination[], places: Place[]) {
  return destinations.map((d) => {
    const own = places.filter((p) => p.destinationId === d.id).sort(byRating);
    const named = (...types: PlaceType[]) => own.filter((p) => types.includes(p.type)).map((p) => p.name);
    const sights = named('landmarks', 'nature', 'experiences').slice(0, 8).join('، ');
    return {
      name: d.name,
      whyVisit: sights ? `${d.whyVisit} من أماكنها: ${sights}.` : d.whyVisit,
      topHotels: onePerPlace([...named('hotels'), ...d.topHotels]),
      topRestaurants: onePerPlace([...named('food'), ...d.topRestaurants]),
      bestMonths: d.bestMonths,
    };
  });
}
