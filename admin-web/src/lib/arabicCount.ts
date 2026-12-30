type Forms = { one: string; two: string; few: string; many: string };

export const PLACES: Forms = { one: 'مكان واحد', two: 'مكانين', few: 'أماكن', many: 'مكان' };
export const STAMPS: Forms = { one: 'ختم سفر واحد', two: 'ختمين سفر', few: 'أختام سفر', many: 'ختم سفر' };
export const PEOPLE: Forms = { one: 'شخص واحد', two: 'شخصين', few: 'أشخاص', many: 'شخص' };
export const DEVICES: Forms = { one: 'جهاز واحد', two: 'جهازين', few: 'أجهزة', many: 'جهاز' };
export const HOURS: Forms = { one: 'ساعة', two: 'ساعتين', few: 'ساعات', many: 'ساعة' };
export const DAYS: Forms = { one: 'يوم واحد', two: 'يومين', few: 'أيام', many: 'يوم' };
export const REPORTS: Forms = { one: 'بلاغ واحد', two: 'بلاغين', few: 'بلاغات', many: 'بلاغ' };
export const MEMBERS: Forms = { one: 'عضو واحد', two: 'عضوين', few: 'أعضاء', many: 'عضو' };

/** Arabic counting: مكان واحد، مكانين، 5 أماكن، 12 مكان. Same rule as src/lib/arabicCount.ts in the app. */
export function countOf(n: number, forms: Forms): string {
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  const lastTwo = n % 100;
  return `${n.toLocaleString('en-US')} ${lastTwo >= 3 && lastTwo <= 10 ? forms.few : forms.many}`;
}
