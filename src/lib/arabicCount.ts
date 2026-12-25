type Forms = { one: string; two: string; few: string; many: string };

export const PLACES: Forms = { one: 'مكان واحد', two: 'مكانين', few: 'أماكن', many: 'مكان' };
export const RESULTS: Forms = { one: 'نتيجة واحدة', two: 'نتيجتين', few: 'نتائج', many: 'نتيجة' };
export const MEMBERS: Forms = { one: 'عضو واحد', two: 'عضوين', few: 'أعضاء', many: 'عضو' };
export const PEOPLE: Forms = { one: 'شخص واحد', two: 'شخصين', few: 'أشخاص', many: 'شخص' };
export const FRIENDS: Forms = { one: 'صديق واحد', two: 'صديقين', few: 'أصدقاء', many: 'صديق' };
export const REVIEWS: Forms = { one: 'تقييم واحد', two: 'تقييمين', few: 'تقييمات', many: 'تقييم' };
export const COUNTRIES: Forms = { one: 'دولة واحدة', two: 'دولتين', few: 'دول', many: 'دولة' };
export const CITIES: Forms = { one: 'مدينة واحدة', two: 'مدينتين', few: 'مدن', many: 'مدينة' };
export const CHANGES: Forms = { one: 'تغيير واحد', two: 'تغييرين', few: 'تغييرات', many: 'تغيير' };
export const SAVED: Forms = { one: 'محفوظ واحد', two: 'محفوظين', few: 'محفوظات', many: 'محفوظ' };
export const DOCUMENTS: Forms = { one: 'وثيقة واحدة', two: 'وثيقتين', few: 'وثائق', many: 'وثيقة' };
export const REQUESTS: Forms = { one: 'طلب جديد', two: 'طلبين جديدين', few: 'طلبات جديدة', many: 'طلب جديد' };
const MINUTES: Forms = { one: 'دقيقة', two: 'دقيقتين', few: 'دقائق', many: 'دقيقة' };
const HOURS: Forms = { one: 'ساعة', two: 'ساعتين', few: 'ساعات', many: 'ساعة' };
export const DAYS: Forms = { one: 'يوم', two: 'يومين', few: 'أيام', many: 'يوم' };

/** Arabic counting: مكان واحد، مكانين، 5 أماكن، 12 مكان */
export function countOf(n: number, forms: Forms): string {
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  const lastTwo = n % 100;
  return `${n.toLocaleString('en-US')} ${lastTwo >= 3 && lastTwo <= 10 ? forms.few : forms.many}`;
}

/** الآن، قبل دقيقتين، قبل 5 ساعات، قبل يوم */
export function timeAgo(ts: number): string {
  const minutes = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (minutes < 1) return 'الآن';
  if (minutes < 60) return `قبل ${countOf(minutes, MINUTES)}`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `قبل ${countOf(hours, HOURS)}`;
  return `قبل ${countOf(Math.round(hours / 24), DAYS)}`;
}
