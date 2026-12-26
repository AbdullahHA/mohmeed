/** Where travelers go, by the name staff know it with. The value is the IANA name the database checks. */
export const TIME_ZONES: [zone: string, label: string][] = [
  ['Asia/Riyadh', 'السعودية'],
  ['Asia/Dubai', 'الإمارات'],
  ['Asia/Kuwait', 'الكويت'],
  ['Asia/Qatar', 'قطر'],
  ['Asia/Bahrain', 'البحرين'],
  ['Asia/Muscat', 'عُمان'],
  ['Asia/Aden', 'اليمن'],
  ['Asia/Baghdad', 'العراق'],
  ['Asia/Amman', 'الأردن'],
  ['Asia/Beirut', 'لبنان'],
  ['Asia/Damascus', 'سوريا'],
  ['Africa/Cairo', 'مصر'],
  ['Africa/Khartoum', 'السودان'],
  ['Africa/Tunis', 'تونس'],
  ['Africa/Algiers', 'الجزائر'],
  ['Africa/Casablanca', 'المغرب'],
  ['Europe/Istanbul', 'تركيا'],
  ['Asia/Tbilisi', 'جورجيا'],
  ['Asia/Baku', 'أذربيجان'],
  ['Asia/Yerevan', 'أرمينيا'],
  ['Asia/Almaty', 'كازاخستان'],
  ['Asia/Tashkent', 'أوزبكستان'],
  ['Europe/London', 'بريطانيا'],
  ['Europe/Dublin', 'أيرلندا'],
  ['Europe/Lisbon', 'البرتغال'],
  ['Europe/Madrid', 'إسبانيا'],
  ['Europe/Paris', 'فرنسا'],
  ['Europe/Rome', 'إيطاليا'],
  ['Europe/Zurich', 'سويسرا'],
  ['Europe/Vienna', 'النمسا'],
  ['Europe/Berlin', 'ألمانيا'],
  ['Europe/Amsterdam', 'هولندا'],
  ['Europe/Brussels', 'بلجيكا'],
  ['Europe/Prague', 'التشيك'],
  ['Europe/Budapest', 'المجر'],
  ['Europe/Warsaw', 'بولندا'],
  ['Europe/Sarajevo', 'البوسنة'],
  ['Europe/Athens', 'اليونان'],
  ['Europe/Stockholm', 'السويد'],
  ['Europe/Oslo', 'النرويج'],
  ['Europe/Moscow', 'روسيا (موسكو)'],
  ['Indian/Maldives', 'المالديف'],
  ['Indian/Mauritius', 'موريشيوس'],
  ['Indian/Mahe', 'سيشل'],
  ['Africa/Dar_es_Salaam', 'تنزانيا وزنجبار'],
  ['Africa/Nairobi', 'كينيا'],
  ['Africa/Johannesburg', 'جنوب أفريقيا'],
  ['Asia/Karachi', 'باكستان'],
  ['Asia/Kolkata', 'الهند'],
  ['Asia/Colombo', 'سريلانكا'],
  ['Asia/Bangkok', 'تايلاند'],
  ['Asia/Ho_Chi_Minh', 'فيتنام'],
  ['Asia/Kuala_Lumpur', 'ماليزيا'],
  ['Asia/Singapore', 'سنغافورة'],
  ['Asia/Jakarta', 'إندونيسيا (جاكرتا)'],
  ['Asia/Makassar', 'إندونيسيا (بالي)'],
  ['Asia/Manila', 'الفلبين'],
  ['Asia/Hong_Kong', 'هونغ كونغ'],
  ['Asia/Shanghai', 'الصين'],
  ['Asia/Seoul', 'كوريا الجنوبية'],
  ['Asia/Tokyo', 'اليابان'],
  ['Australia/Sydney', 'أستراليا (سيدني)'],
  ['America/New_York', 'أمريكا (نيويورك)'],
  ['America/Chicago', 'أمريكا (شيكاغو)'],
  ['America/Los_Angeles', 'أمريكا (لوس أنجلوس)'],
  ['America/Toronto', 'كندا (تورنتو)'],
  ['America/Vancouver', 'كندا (فانكوفر)'],
  ['America/Sao_Paulo', 'البرازيل (ساو باولو)'],
];

/** What a city without a time zone of its own is shown in. */
export const DEFAULT_ZONE = 'Asia/Riyadh';

/** What the clock at that place shows, as a datetime-local field takes it: "2027-01-03T20:00". */
export const wallTime = (iso: string, zone: string) =>
  new Date(iso).toLocaleString('sv-SE', { timeZone: zone }).slice(0, 16).replace(' ', 'T');

/** The moment that place's clock shows this. The opposite of wallTime. */
export function momentOf(wall: string, zone: string): string {
  const asUtc = Date.parse(`${wall}Z`);
  const offsetAt = (ms: number) => Date.parse(`${wallTime(new Date(ms).toISOString(), zone)}Z`) - Math.floor(ms / 60000) * 60000;
  // The second pass is for a day the clocks change.
  const guess = asUtc - offsetAt(asUtc);
  return new Date(asUtc - offsetAt(guess)).toISOString();
}
