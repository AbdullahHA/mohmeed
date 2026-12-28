type Forms = { one: string; two: string; few: string; many: string };

export const PLACES: Forms = { one: 'مكان واحد', two: 'مكانين', few: 'أماكن', many: 'مكان' };
export const RESULTS: Forms = { one: 'نتيجة واحدة', two: 'نتيجتين', few: 'نتائج', many: 'نتيجة' };
export const MEMBERS: Forms = { one: 'عضو واحد', two: 'عضوين', few: 'أعضاء', many: 'عضو' };
export const QUESTIONS: Forms = { one: 'سؤال واحد', two: 'سؤالين', few: 'أسئلة', many: 'سؤال' };
export const PEOPLE: Forms = { one: 'شخص واحد', two: 'شخصين', few: 'أشخاص', many: 'شخص' };
export const FRIENDS: Forms = { one: 'صديق واحد', two: 'صديقين', few: 'أصدقاء', many: 'صديق' };
export const REVIEWS: Forms = { one: 'تقييم واحد', two: 'تقييمين', few: 'تقييمات', many: 'تقييم' };
export const COUNTRIES: Forms = { one: 'دولة واحدة', two: 'دولتين', few: 'دول', many: 'دولة' };
export const CITIES: Forms = { one: 'مدينة واحدة', two: 'مدينتين', few: 'مدن', many: 'مدينة' };
export const CHANGES: Forms = { one: 'تغيير واحد', two: 'تغييرين', few: 'تغييرات', many: 'تغيير' };
export const SAVED: Forms = { one: 'محفوظ واحد', two: 'محفوظين', few: 'محفوظات', many: 'محفوظ' };
export const DOCUMENTS: Forms = { one: 'وثيقة واحدة', two: 'وثيقتين', few: 'وثائق', many: 'وثيقة' };
export const TRIP_DOCUMENTS: Forms = { one: 'مستند واحد', two: 'مستندين', few: 'مستندات', many: 'مستند' };
export const ACTIVITIES: Forms = { one: 'نشاط واحد', two: 'نشاطين', few: 'أنشطة', many: 'نشاط' };
export const STAMPS: Forms = { one: 'ختم واحد', two: 'ختمين', few: 'أختام', many: 'ختم' };
export const REQUESTS: Forms = { one: 'طلب جديد', two: 'طلبين جديدين', few: 'طلبات جديدة', many: 'طلب جديد' };
export const TASKS: Forms = { one: 'مهمة واحدة', two: 'مهمتين', few: 'مهام', many: 'مهمة' };
export const FOLLOWERS: Forms = { one: 'متابع واحد', two: 'متابعين', few: 'متابعين', many: 'متابع' };
const MINUTES: Forms = { one: 'دقيقة', two: 'دقيقتين', few: 'دقائق', many: 'دقيقة' };
const HOURS: Forms = { one: 'ساعة', two: 'ساعتين', few: 'ساعات', many: 'ساعة' };
export const SHARES: Forms = { one: 'نصيب واحد', two: 'نصيبين', few: 'أنصبة', many: 'نصيب' };
export const DAYS: Forms = { one: 'يوم', two: 'يومين', few: 'أيام', many: 'يوم' };

/** The word under a number written on its own: 5 أماكن، 12 مكان */
export function wordFor(n: number, forms: Forms): string {
  const lastTwo = n % 100;
  return lastTwo >= 3 && lastTwo <= 10 ? forms.few : forms.many;
}

/** Arabic counting: مكان واحد، مكانين، 5 أماكن، 12 مكان */
export function countOf(n: number, forms: Forms): string {
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  return `${n.toLocaleString('en-US')} ${wordFor(n, forms)}`;
}

/** The word alone, for a number shown above it: 1 دولة، 5 دول، 12 دولة */
export function unitOf(n: number, forms: Forms): string {
  const lastTwo = n % 100;
  return n === 0 || (lastTwo >= 2 && lastTwo <= 10) ? forms.few : forms.many;
}

/** دقيقتين، 5 ساعات، يوم */
export function duration(minutes: number): string {
  if (minutes < 60) return countOf(minutes, MINUTES);
  const hours = Math.round(minutes / 60);
  return hours < 24 ? countOf(hours, HOURS) : countOf(Math.round(hours / 24), DAYS);
}

/** الآن، قبل دقيقتين، قبل 5 ساعات، قبل يوم */
export function timeAgo(ts: number): string {
  const minutes = Math.max(0, Math.round((Date.now() - ts) / 60000));
  return minutes < 1 ? 'الآن' : `قبل ${duration(minutes)}`;
}
