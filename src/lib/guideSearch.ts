import { PLACE_TYPE_LABELS, type Place, type PlaceType } from '../data/places';
import type { Destination } from '../data/destinations';
import type { ChatMessage } from '../types';
import { foldArabic } from './arabic';

// Answers سند's simple "show me places" questions from the app's own places:
// instant, free, and available to guests. Anything it doesn't fully understand
// is left to the guide-chat function.

const MAX_CARDS = 5;
// Fewer than this isn't much of a list, so guide-chat is asked as well.
const ENOUGH_CARDS = 3;

const TYPE_WORDS: Partial<Record<PlaceType, string[]>> = {
  food: ['مطعم', 'مطاعم', 'اكل', 'غدا', 'غداء', 'عشا', 'عشاء', 'فطور'],
  cafe: ['كافيه', 'كافيهات', 'كوفي', 'قهوه', 'مقهي', 'مقاهي'],
  hotels: ['فندق', 'فنادق', 'سكن', 'منتجع', 'منتجعات'],
  shopping: ['تسوق', 'مول', 'مولات', 'سوق', 'اسواق'],
  nature: ['طبيعه'],
  landmarks: ['معلم', 'معالم', 'اثار', 'متحف', 'متاحف'],
  experiences: ['تجربه', 'تجارب'],
};

const ANY_PLACE_WORDS = ['مكان', 'اماكن'];

// Words that don't change what is being asked for.
const FILLER_WORDS = new Set([
  'ابي', 'ابغي', 'ابغا', 'ابا', 'اريد', 'عطني', 'اعطني', 'وريني', 'ورني', 'دور', 'لي', 'لنا', 'اقترح', 'علي',
  'وش', 'ايش', 'شنو', 'ما', 'هي', 'هو', 'في', 'فيه', 'ب', 'من', 'عن', 'وين', 'اين', 'يا', 'سند', 'لو', 'سمحت',
  'افضل', 'احسن', 'اشهر', 'اهم', 'ابرز', 'حلو', 'حلوه', 'زين', 'زينه', 'بس',
]);

function tokenize(text: string): string[] {
  return foldArabic(text)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function dropArticle(word: string): string {
  return word.length > 3 && word.startsWith('ال') ? word.slice(2) : word;
}

// "بالعلا", "للرياض" and "وجدة" all name a city with letters attached to it.
function wordForms(word: string): string[] {
  const forms = [word];
  if (word.startsWith('لل') && word.length > 4) forms.push(word.slice(2));
  if (/^[وفبلك]/.test(word) && word.length > 3) forms.push(word.slice(1));
  return forms.map(dropArticle);
}

function sameWord(typed: string, target: string): boolean {
  return wordForms(typed).includes(dropArticle(target));
}

function findPhrase(words: string[], phrase: string[]): number {
  if (phrase.length === 0) return -1;
  for (let i = 0; i + phrase.length <= words.length; i += 1) {
    if (phrase.every((target, j) => sameWord(words[i + j], target))) return i;
  }
  return -1;
}

function findDestination(words: string[], destinations: Destination[]) {
  for (const destination of destinations) {
    const phrase = tokenize(destination.name);
    const at = findPhrase(words, phrase);
    if (at >= 0) return { destination, rest: [...words.slice(0, at), ...words.slice(at + phrase.length)] };
  }
  return null;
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

export function searchAppPlaces(
  question: string,
  earlierQuestions: string[],
  destinations: Destination[],
  places: Place[]
): GuideSearchResult | null {
  const words = tokenize(question);

  // A place asked for by name: "مدائن صالح" or "وين جبل الفيل".
  const core = words.filter((w) => !FILLER_WORDS.has(w));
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
    const place = [...named].sort(byRating)[0];
    return { complete: true, text: place.description || place.name, placeIds: [place.id] };
  }

  const found = findDestination(words, destinations);
  const rest = (found ? found.rest : words).filter((w) => !FILLER_WORDS.has(w));

  const types = (Object.keys(TYPE_WORDS) as PlaceType[]).filter((type) =>
    rest.some((w) => TYPE_WORDS[type]!.some((t) => sameWord(w, t)))
  );
  const asksAny = rest.some((w) => ANY_PLACE_WORDS.some((t) => sameWord(w, t)));
  if (types.length === 0 && !asksAny) return null;

  // "مطاعم رومانسية" or a city the app doesn't have: a list of every
  // restaurant would answer a different question.
  const understood = [...ANY_PLACE_WORDS, ...types.flatMap((type) => TYPE_WORDS[type]!)];
  if (rest.some((w) => !understood.some((t) => sameWord(w, t)))) return null;

  // "اقترح مطاعم بس" carries on from the city asked about before it.
  let destination = found?.destination;
  for (let i = earlierQuestions.length - 1; !destination && i >= 0; i -= 1) {
    destination = findDestination(tokenize(earlierQuestions[i]), destinations)?.destination;
  }
  if (!destination) return null;
  const { id: destinationId, name: destinationName } = destination;

  // جبل الفيل is saved as nature, and people still call it one of العلا's معالم.
  const wantsNature = rest.some((w) => sameWord(w, 'معالم') || sameWord(w, 'معلم'));
  const matches = places
    .filter(
      (p) =>
        p.destinationId === destinationId &&
        (types.length === 0 || types.includes(p.type) || (wantsNature && p.type === 'nature'))
    )
    .sort(byRating);
  if (matches.length === 0) return null;

  const what = types.length > 0 ? types.map((type) => PLACE_TYPE_LABELS[type]).join(' و') : 'أماكن';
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
  const names = placesForMessage(message, places).map((p) => `- ${p.name}`);
  return names.length > 0 ? `${message.text}\n${names.join('\n')}` : message.text;
}
