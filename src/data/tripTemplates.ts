import type { BudgetCategory, ItinerarySlot, TripTemplate, TripTemplateItem } from '../types';
import { toIsoDate } from '../lib/tripDates';

/** Signs the plans that come with the app. */
export const APP_TEAM = 'فريق يلا نسافر';

type Stop = [day: number, slot: ItinerarySlot | null, label: string, category?: BudgetCategory, placeId?: string];

const plan = (id: string, title: string, destinationId: string, days: number, stops: Stop[], season?: TripTemplate['season']): TripTemplate => ({
  id,
  title,
  destinationId,
  authorName: APP_TEAM,
  isMine: false,
  days,
  season,
  items: stops.map(([day, slot, label, category = 'activities', placeId], index): TripTemplateItem => ({
    id: `${id}-${index}`,
    category,
    label,
    day,
    slot: slot ?? undefined,
    placeId,
  })),
});

const EID_BREAK = { label: 'إجازة العيد', until: '2027-03-13' };

export const seedTripTemplates: TripTemplate[] = [
  plan('tpl-eid-alula', 'العلا مع الأطفال', 'alula', 3, [
    [1, 'afternoon', 'البلدة القديمة بالعلا', 'activities', 'alula-old-town'],
    [1, 'evening', 'مطل حرة عويرض', 'activities', 'harrat-viewpoint'],
    [2, 'morning', 'الحِجر (مدائن صالح)', 'activities', 'hegra-alula'],
    [2, 'afternoon', 'جبل الفيل', 'activities', 'elephant-rock-alula'],
    [3, 'morning', 'دادان', 'activities', 'dadan'],
    [3, 'afternoon', 'مرايا', 'activities', 'maraya-alula'],
  ], EID_BREAK),
  plan('tpl-eid-abha', 'أبها وجبالها مع العائلة', 'abha', 4, [
    [1, 'afternoon', 'قرية المفتاحة'],
    [1, 'evening', 'ممشى الضباب'],
    [2, 'morning', 'قرية رجال ألمع'],
    [2, 'evening', 'الجبل الأخضر'],
    [3, 'morning', 'متنزه دلغان'],
    [3, 'afternoon', 'سوق الثلاثاء الشعبي', 'other'],
    [4, 'morning', 'متنزه الحبلة'],
  ], EID_BREAK),
  plan('tpl-eid-jeddah', 'جدة: بحر وبلد للعائلة', 'jeddah', 3, [
    [1, 'afternoon', 'فقيه أكواريوم', 'activities', 'fakieh-aquarium'],
    [1, 'evening', 'واجهة جدة البحرية', 'activities', 'jeddah-waterfront'],
    [2, 'afternoon', 'بيت نصيف وحارات البلد', 'activities', 'nasseef-house'],
    [2, 'evening', 'سوق العلوي', 'other', 'souq-al-alawi'],
    [3, 'afternoon', 'تيم لاب بلا حدود', 'activities', 'teamlab-jeddah'],
    [3, 'evening', 'نافورة الملك فهد من الكورنيش', 'activities', 'king-fahd-fountain'],
  ], EID_BREAK),
  plan('tpl-eid-riyadh', 'الرياض: من الدرعية للبوليفارد', 'riyadh', 3, [
    [1, 'morning', 'المتحف الوطني السعودي', 'activities', 'national-museum-riyadh'],
    [1, 'afternoon', 'قصر المصمك وسوق الزل', 'activities', 'masmak-palace'],
    [2, 'afternoon', 'حي الطريف بالدرعية', 'activities', 'at-turaif'],
    [2, 'evening', 'مطل البجيري', 'food', 'bujairi-terrace'],
    [3, 'afternoon', 'حديقة الملك عبدالله بالملز', 'activities', 'king-abdullah-park-malaz'],
    [3, 'evening', 'بوليفارد رياض سيتي', 'activities', 'boulevard-riyadh'],
  ], EID_BREAK),
  plan('tpl-eid-marbella', 'ماربيا وروندا مع العائلة', 'marbella', 5, [
    [1, 'afternoon', 'ساحة البرتقال بالبلدة القديمة'],
    [1, 'evening', 'ممشى ماربيا على البحر'],
    [2, 'morning', 'قرية ميخاس البيضاء'],
    [2, 'afternoon', 'بيوبارك فوينخيرولا للحيوانات'],
    [3, 'morning', 'روندا والجسر الجديد'],
    [4, 'morning', 'قصبة ملقا'],
    [4, 'afternoon', 'متحف بيكاسو بملقا'],
    [5, 'afternoon', 'بويرتو بانوس'],
  ], EID_BREAK),
  plan('tpl-alula-weekend', 'نهاية أسبوع بالعلا: مغامرة وتراث', 'alula', 3, [
    [1, null, 'Shaden Resort، ليلتين', 'hotels'],
    [1, 'dinner', 'عشاء في مطعم صحارى', 'food'],
    [2, 'morning', 'جولة حرة عويرض عند الشروق'],
    [2, 'afternoon', 'الحِجر والمقابر النبطية', 'activities', 'hegra-alula'],
    [3, 'morning', 'البلدة القديمة بالعلا', 'activities', 'alula-old-town'],
  ]),
  plan('tpl-redsea-dive', 'غوص وفخامة بالبحر الأحمر', 'redsea', 4, [
    [1, null, 'St. Regis Red Sea Resort، 3 ليالي', 'hotels'],
    [2, 'morning', 'أول رحلة غوص مع مدرب معتمد'],
    [2, 'dinner', 'عشاء في Turquoiz', 'food'],
    [3, 'morning', 'ثاني رحلة غوص مع مدرب معتمد'],
    [4, 'morning', 'جولة بين الجزر بقارب خاص', 'transport'],
  ]),
  plan('tpl-riyadh-family', 'عطلة عائلية بالرياض', 'riyadh', 2, [
    [1, null, 'Kimpton KAFD Riyadh، ليلة', 'hotels'],
    [1, 'evening', 'بوليفارد رياض سيتي', 'activities', 'boulevard-riyadh'],
    [2, 'lunch', 'غداء عائلي بالقرب من بوابة الدرعية', 'food'],
  ]),
  plan('tpl-jeddah-food', 'جولة مأكولات بحرية بجدة', 'jeddah', 2, [
    [1, 'lunch', 'غداء في Al Nakheel Seafood', 'food'],
    [1, 'evening', 'تمشية بالبلد التاريخية'],
    [2, 'dinner', 'عشاء في Byblos', 'food'],
  ]),
];

const inSeason = (template: TripTemplate, now: Date) => !!template.season && template.season.until >= toIsoDate(now);

/** The label of a plan made for a season that hasn't passed. */
export function seasonLabel(template: TripTemplate, now: Date): string | null {
  return inSeason(template, now) ? template.season!.label : null;
}

/** The team's plans, the ones for this season first. */
export function teamPlansFor(now: Date): TripTemplate[] {
  return [...seedTripTemplates].sort((a, b) => Number(inSeason(b, now)) - Number(inSeason(a, now)));
}
