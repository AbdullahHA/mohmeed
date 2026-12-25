import { countOf, PEOPLE } from './arabicCount';
import type { ChecklistItem, Trip, TripNeed, TripPerson, TripPersonKind } from '../types';

export const PERSON_KIND_LABELS: Record<TripPersonKind, string> = {
  adult: 'بالغ',
  senior: 'من كبار السن',
  child: 'طفل',
};

/** بدون حساب · من كبار السن · كرسي متحرك */
export function personLabel(person: TripPerson): string {
  if (person.source === 'web') return 'من المتصفح · بدون حساب';
  return [
    'بدون حساب',
    person.kind === 'adult' ? null : person.needs.includes('kids_under_5') ? 'طفل تحت 5 سنوات' : PERSON_KIND_LABELS[person.kind],
    person.needs.includes('wheelchair') ? 'كرسي متحرك' : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** «نورة», or «أبو فهد» and «عبد الله» whole. */
export function shortName(name: string): string {
  const words = name.trim().split(/\s+/);
  return words.slice(0, /^([أا]بو|[أا]م|عبد|بنت|بن|آل)$/.test(words[0]) ? 2 : 1).join(' ');
}

/** أنت ونورة · نورة وفهد معك · نورة، فهد، وريم معك · نورة، فهد، و3 أشخاص معك */
export function withYou(names: string[]): string {
  const short = names.map(shortName);
  if (short.length === 0) return 'لحالك';
  if (short.length === 1) return `أنت و${short[0]}`;
  if (short.length === 2) return `${short[0]} و${short[1]} معك`;
  const rest = short.length === 3 ? short[2] : countOf(short.length - 2, PEOPLE);
  return `${short[0]}، ${short[1]}، و${rest} معك`;
}

/** The names of everyone on the trip but `meId`, with or without an account. */
export function otherNames(trip: Pick<Trip, 'members' | 'memberIds' | 'people'>, meId: string | undefined): string[] {
  const members = trip.memberIds.filter((id) => id !== meId).map((id) => trip.members?.find((m) => m.id === id)?.name ?? 'عضو');
  return [...members, ...(trip.people ?? []).map((p) => p.name)];
}

/** What was chosen for the trip, and what its people need. */
export function tripNeeds(trip: Pick<Trip, 'needs' | 'people'>): TripNeed[] {
  return [...new Set([...trip.needs, ...(trip.people ?? []).flatMap((p) => p.needs)])];
}

const NEED_WORDS: Record<TripNeed, string> = {
  kids_under_5: 'أطفال تحت 5 سنوات',
  elderly: 'كبار سن',
  wheelchair: 'شخص على كرسي متحرك',
};

/** «، معنا أطفال تحت 5 سنوات وكبار سن», to end a question to سند with. */
export function needsPhrase(needs: TripNeed[]): string {
  return needs.length > 0 ? `، معنا ${needs.map((need) => NEED_WORDS[need]).join(' و')}` : '';
}

type Preparation = Pick<ChecklistItem, 'group' | 'title' | 'personId'>;

const PREPARATIONS: Record<TripNeed, Preparation[]> = {
  kids_under_5: [{ group: 'الشنطة', title: 'كرسي سيارة للطفل' }],
  elderly: [{ group: 'الشنطة', title: 'أدوية الوالدين' }],
  wheelchair: [
    { group: 'الحجوزات', title: 'غرفة تناسب الكرسي المتحرك' },
    { group: 'الحجوزات', title: 'مساعدة الكرسي المتحرك في المطار' },
  ],
};
const PERSONAL: Partial<Record<TripNeed, string>> = { kids_under_5: 'كرسي سيارة', elderly: 'أدوية' };

/** What the family's needs add to the checklist, without what is there already. */
export function needPreparations(trip: Pick<Trip, 'needs' | 'people' | 'checklist'>): Preparation[] {
  const missing = (item: Preparation) => !trip.checklist.some((c) => c.title === item.title);
  return tripNeeds(trip).flatMap((need) => {
    const general = PREPARATIONS[need];
    const word = PERSONAL[need];
    const people = (trip.people ?? []).filter((p) => p.needs.includes(need));
    // By name when we know who it's for, unless the general one is there.
    if (!word || people.length === 0 || !general.every(missing)) return general.filter(missing);
    return people.map((p) => ({ group: general[0].group, title: `${word} ${p.name}`, personId: p.id })).filter(missing);
  });
}
