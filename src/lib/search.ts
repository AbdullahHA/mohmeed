import { PLACE_TYPE_LABELS, type Place, type PlaceType } from '../data/places';
import { ASKED_CITIES } from '../data/askedCities';
import type { Destination } from '../data/destinations';
import { foldArabic } from './arabic';
import type { EventRow } from './events';
import { supabase } from './supabase';

/** A text as the words it's compared by. NFD takes the hamza off "ئ" and the
 * accent off "é", so both are dropped like any other mark. */
function searchWords(text: string): string[] {
  // «العلى» is a common way to write العلا, and folded it would be "العلي".
  const spelled = text.replace(/(?<!\p{L})([وف]?(?:ب?ال|لل))على(?!\p{L})/gu, '$1علا');
  return foldArabic(spelled.normalize('NFD'))
    .replace(/[\u0300-\u036fء]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** "الحجر", "بالحجر" and "للحجر" are all looked up as "حجر". */
const withoutArticle = (word: string) => word.replace(/^(?:ال|بال|لل)(?=..)/, '');

const EXACT = 3;
/** The same word in another shape: with a letter attached, its plural, another name for it. */
const SAME = 2;
/** One letter off. */
const CLOSE = 1;

/** "ببرج", "وبرج", "وبالبرج" without what is attached. Three letters have to stay: "باب" isn't "اب". */
function detached(word: string): string[] {
  const left = [/^و(?=...)/, /^ب(?=...)/, /^وب(?=...)/, /^وال(?=...)/, /^وبال(?=...)/, /^ولل(?=...)/].flatMap((start) => {
    const rest = word.replace(start, '');
    return rest === word ? [] : [rest];
  });
  // "نافورة" and "نافورات".
  if (/...ات$/.test(word)) left.push(word.replace(/ات$/, 'ه'));
  return left.map(withoutArticle);
}

/** Each line is one meaning. A kind of place answers to all of its line. */
const KIND_WORDS: Partial<Record<PlaceType, string>> = {
  food: 'مطعم مطاعم اكل restaurant restaurants food',
  cafe: 'كافيه كافيهات قهوة قهاوي مقهى مقاهي كوفي cafe cafes coffee',
  hotels: 'فندق فنادق منتجع منتجعات hotel hotels resort',
  shopping: 'تسوق سوق أسواق مول مولات shopping mall malls',
  landmarks: 'معلم معالم آثار landmark landmarks',
  experiences: 'تجربة تجارب experience experiences',
  events: 'فعالية فعاليات event events',
  nature: 'طبيعة nature',
};
const SAME_WORDS = [
  ...Object.values(KIND_WORDS),
  'شاطئ شواطئ بلاج كورنيش ساحل سواحل beach beaches',
  'متحف متاحف museum museums',
  'حديقة حدائق منتزه منتزهات',
  'مسجد مساجد جامع mosque',
  'جبل جبال mountain mountains',
  'قصر قصور palace',
  'قلعة قلاع castle',
  'نافورة نوافير fountain',
  'مطل مطلات إطلالة إطلالات',
  'ملاهي ملهى ألعاب',
].map((line) => searchWords(line).map(withoutArticle));
/** The kinds people misspell without meaning another word. */
const FORGIVEN: PlaceType[] = ['food', 'cafe', 'hotels'];

const CITY_NAMES: Record<string, string> = Object.fromEntries(
  Object.entries({
    الرياض: 'riyadh|riyad', جدة: 'jeddah|jiddah|jedda', العلا: 'alula|al ula', أبها: 'abha', 'البحر الأحمر': 'red sea|redsea',
    ماربيا: 'marbella', مكة: 'makkah|mecca', 'المدينة المنورة': 'madinah|medina', الدمام: 'dammam', الخبر: 'khobar',
    الظهران: 'dhahran', الأحساء: 'ahsa|hofuf', الطائف: 'taif', الباحة: 'baha', جازان: 'jazan|jizan', نجران: 'najran',
    تبوك: 'tabuk', أملج: 'umluj', نيوم: 'neom', ينبع: 'yanbu', حائل: 'hail', القصيم: 'qassim', الدرعية: 'diriyah',
    دبي: 'dubai', أبوظبي: 'abu dhabi', الشارقة: 'sharjah', الدوحة: 'doha', المنامة: 'manama', مسقط: 'muscat', صلالة: 'salalah',
    القاهرة: 'cairo', 'شرم الشيخ': 'sharm', بيروت: 'beirut', مراكش: 'marrakech|marrakesh', إسطنبول: 'istanbul', طرابزون: 'trabzon',
    لندن: 'london', باريس: 'paris', روما: 'rome', مدريد: 'madrid', برشلونة: 'barcelona', فيينا: 'vienna', طوكيو: 'tokyo',
    بانكوك: 'bangkok', بالي: 'bali', المالديف: 'maldives', نيويورك: 'new york',
  }).map(([name, english]) => [cityKey(name), english])
);
function cityKey(name: string): string {
  return searchWords(name).map(withoutArticle).join(' ');
}
/** A city's names in English letters. */
export const englishCityNames = (name: string): string[] => CITY_NAMES[cityKey(name)]?.split('|') ?? [];
const cityTexts = (name: string | undefined) => (name ? [name, CITY_NAMES[cityKey(name)] ?? ''] : []);

/** Whether one letter was missed, added, changed or swapped with the next one. */
function oneLetterOff(typed: string, word: string): boolean {
  if (typed.length < 4 || word.length < 4 || Math.abs(typed.length - word.length) > 1) return false;
  // "رياضة" isn't a misspelled "رياض".
  if (typed.startsWith(word)) return false;
  let i = 0;
  while (i < typed.length && typed[i] === word[i]) i += 1;
  const rest = (a: number, b: number) => typed.slice(i + a) === word.slice(i + b);
  return rest(1, 1) || rest(1, 0) || rest(0, 1) || (typed[i] === word[i + 1] && typed[i + 1] === word[i] && rest(2, 2));
}

type Word = { word: string; bare: string; forms: string[]; meanings: number[] };
/** Kept, because the same few hundred words are compared at every letter typed. */
const known = new Map<string, Word>();
function understand(word: string): Word {
  let found = known.get(word);
  if (!found) {
    const bare = withoutArticle(word);
    const forms = [...new Set([bare, ...detached(word)])];
    found = { word, bare, forms, meanings: SAME_WORDS.flatMap((line, i) => (forms.some((f) => line.includes(f)) ? [i] : [])) };
    known.set(word, found);
  }
  return found;
}

function wordLevel(typed: Word, text: Word): number {
  if (text.word.startsWith(typed.word) || text.bare.startsWith(typed.bare)) return EXACT;
  if (typed.forms.some((t) => t.length > 2 && text.forms.some((w) => w.startsWith(t)))) return SAME;
  if (typed.meanings.some((m) => text.meanings.includes(m))) return SAME;
  // "ملاهي" is a word of its own, not a misspelled "مقاهي".
  if (typed.meanings.length > 0) return 0;
  return oneLetterOff(typed.word, text.word) || typed.forms.some((t) => text.forms.some((w) => oneLetterOff(t, w))) ? CLOSE : 0;
}

const textWords = new Map<string, Word[]>();
function wordsOf(text: string): Word[] {
  let found = textWords.get(text);
  if (!found) {
    found = searchWords(text).map(understand);
    textWords.set(text, found);
  }
  return found;
}

/** Words that only join the others: "مطاعم في الرياض", "أماكن في الرياض". */
const JOINING = new Set(['في', 'من', 'ب', 'و', 'ال', 'in', 'the']);
const PLACE_WORDS = new Set(['مكان', 'اماكن', 'الاماكن']);
function typedWords(query: string): string[] {
  const words = searchWords(query);
  const meant = words.filter((w) => !JOINING.has(w) && !PLACE_WORDS.has(w));
  return meant.length > 0 ? meant : words;
}

/** How well each word typed is found in the texts. */
const levelsIn = (typed: string[], texts: string[]) => {
  const words = texts.flatMap(wordsOf);
  return typed.map((t) => {
    const word = understand(t);
    return words.reduce((best, w) => (best === EXACT ? best : Math.max(best, wordLevel(word, w))), 0);
  });
};

/** Whether every word typed starts a word in one of the texts. Nothing typed matches everything. */
export function matchesSearch(query: string, ...texts: string[]): boolean {
  return levelsIn(searchWords(query), texts).every((level) => level === EXACT);
}

export type FoundContent = {
  cities: Destination[];
  /** Named by the words typed. */
  events: EventRow[];
  places: Place[];
  /** Found by their city or kind, for the end of the list. */
  otherEvents: EventRow[];
};

type Texts<T> = { item: T; name: string[]; about: string[]; forgiven?: string[] };

/** Those whose name has the words first, then those that only are about them. A
 * misspelling counts in a name alone, or beside a word that is spelled right:
 * a guess at a city would bring everything in it. */
function pick<T>(typed: string[], all: Texts<T>[], close: boolean): { byName: T[]; byAbout: T[] } {
  const byName: { item: T; level: number }[] = [];
  const byAbout: { item: T; level: number }[] = [];
  for (const { item, name, about, forgiven = [] } of all) {
    const inName = Math.min(...levelsIn(typed, close ? [...name, ...forgiven] : name));
    if (inName >= (close ? CLOSE : SAME)) {
      byName.push({ item, level: inName });
      continue;
    }
    const levels = levelsIn(typed, [...name, ...about]);
    const level = Math.min(...levels);
    if (close ? level >= CLOSE && Math.max(...levels) >= SAME : level >= SAME) byAbout.push({ item, level });
  }
  const ordered = (list: { item: T; level: number }[]) => list.sort((a, b) => b.level - a.level).map((x) => x.item);
  return { byName: ordered(byName), byAbout: ordered(byAbout) };
}

/** The city or country a search names that we have nothing called after: "الطائف" isn't a misspelled "الطريف". */
export function missingCity(query: string, destinations: Destination[], places: Place[]): string | null {
  const typed = typedWords(query).map(understand);
  const named = (words: string[]) => typed.some((_, i) => words.every((word, j) => typed[i + j]?.forms.includes(word)));
  // "المدينة" and "فنادق المدينة" are about the city. "المدينة القديمة" isn't.
  const madinah = typed.some((t) => t.word === 'المدينه') && typed.every((t) => t.word === 'المدينه' || t.meanings.length > 0);
  const city = madinah
    ? 'المدينة المنورة'
    : ASKED_CITIES.find((name) => [name, ...englishCityNames(name)].some((n) => named(searchWords(n).map(withoutArticle))));
  if (!city) return null;
  const ours = [...destinations, ...places].some((item) => levelsIn(searchWords(city), [item.name]).every((level) => level >= SAME));
  return ours ? null : city;
}

/** Cities by name or country, places and events by name, kind or city. What has
 * the words in its name comes first. Descriptions are read only when nothing
 * else had them, and misspellings are guessed at only after that. */
export function searchContent(query: string, destinations: Destination[], places: Place[], events: EventRow[] = []): FoundContent {
  const typed = typedWords(query);
  if (typed.length === 0) return { cities: [], events: [], places: [], otherEvents: [] };
  // "أماكن" alone, or on the way to "أماكن في الرياض".
  if (typed.some((w) => PLACE_WORDS.has(w))) return { cities: [], events: [], places, otherEvents: [] };
  const cityName = new Map(destinations.map((d) => [d.id, d.name]));
  const cityTextsOf = destinations.map((item) => ({ item, name: cityTexts(item.name), about: [item.country] }));
  const placeTexts = places.map((item) => ({
    item,
    name: [item.name],
    about: [PLACE_TYPE_LABELS[item.type], KIND_WORDS[item.type] ?? '', ...cityTexts(cityName.get(item.destinationId))],
    forgiven: FORGIVEN.includes(item.type) ? [KIND_WORDS[item.type]!] : [],
  }));
  const eventTexts = events.map((item) => ({ item, name: [item.name], about: [item.category, KIND_WORDS.events!, ...cityTexts(item.city)] }));

  const search = (close: boolean): FoundContent => {
    const foundCities = pick(typed, cityTextsOf, close);
    const foundPlaces = pick(typed, placeTexts, close);
    const foundEvents = pick(typed, eventTexts, close);
    return {
      cities: [...foundCities.byName, ...foundCities.byAbout],
      events: foundEvents.byName,
      places: [...foundPlaces.byName, ...foundPlaces.byAbout],
      otherEvents: foundEvents.byAbout,
    };
  };
  const found = search(false);
  if (countFound(found) > 0 || missingCity(query, destinations, places)) return found;
  const described = places.filter((p) => levelsIn(typed, [p.name, p.description]).every((level) => level >= SAME));
  return described.length > 0 ? { ...found, places: described } : search(true);
}

export const countFound = (found: FoundContent): number =>
  found.cities.length + found.events.length + found.places.length + found.otherEvents.length;

const logged = new Set<string>();

/** A finished search the app had nothing for. Only the words are sent, once each time the app is open. */
export function logMissedSearch(query: string): void {
  const words = searchWords(query).join(' ');
  if (words.length < 2 || logged.has(words)) return;
  logged.add(words);
  supabase.rpc('log_missed_search', { _words: query.trim() }).then(
    () => {},
    () => {}
  );
}
