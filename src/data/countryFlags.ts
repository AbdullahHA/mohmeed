import { foldArabic } from '../lib/arabic';
import { COUNTRIES } from './countries';

// Flag emoji are two Unicode regional-indicator symbols, one per ISO
// 3166-1 alpha-2 letter — computed here rather than typed by hand so every
// entry is guaranteed correct instead of relying on 160+ hand-copied emoji.
export function flagFromCode(code: string): string {
  return code
    .toUpperCase()
    .replace(/./g, (char) => String.fromCodePoint(0x1f1e6 + char.charCodeAt(0) - 65));
}

// ISO 3166-1 alpha-2 codes for every entry in COUNTRIES, keyed by the exact
// Arabic name used there so flags stay in sync with that list automatically.
// Israel is intentionally absent from COUNTRIES itself and must stay that way.
const COUNTRY_CODES: Record<string, string> = {
  'أذربيجان': 'AZ',
  'أرمينيا': 'AM',
  'أروغواي': 'UY',
  'أستراليا': 'AU',
  'إسبانيا': 'ES',
  'إستونيا': 'EE',
  'أفغانستان': 'AF',
  'ألبانيا': 'AL',
  'ألمانيا': 'DE',
  'الأرجنتين': 'AR',
  'الإكوادور': 'EC',
  'الإمارات العربية المتحدة': 'AE',
  'الأردن': 'JO',
  'البحرين': 'BH',
  'البرازيل': 'BR',
  'البرتغال': 'PT',
  'البوسنة والهرسك': 'BA',
  'التشيك': 'CZ',
  'الجبل الأسود': 'ME',
  'الجزائر': 'DZ',
  'الدنمارك': 'DK',
  'السعودية': 'SA',
  'السلفادور': 'SV',
  'السنغال': 'SN',
  'السودان': 'SD',
  'السويد': 'SE',
  'الصومال': 'SO',
  'الصين': 'CN',
  'العراق': 'IQ',
  'الفلبين': 'PH',
  'الكاميرون': 'CM',
  'الكونغو': 'CG',
  'الكويت': 'KW',
  'المغرب': 'MA',
  'المكسيك': 'MX',
  'المملكة المتحدة': 'GB',
  'النرويج': 'NO',
  'النمسا': 'AT',
  'الهند': 'IN',
  'الولايات المتحدة الأمريكية': 'US',
  'اليابان': 'JP',
  'اليمن': 'YE',
  'اليونان': 'GR',
  'إندونيسيا': 'ID',
  'إيران': 'IR',
  'أوزبكستان': 'UZ',
  'أوغندا': 'UG',
  'أوكرانيا': 'UA',
  'إيطاليا': 'IT',
  'باكستان': 'PK',
  'باراغواي': 'PY',
  'بلجيكا': 'BE',
  'بلغاريا': 'BG',
  'بنغلاديش': 'BD',
  'بنما': 'PA',
  'بوتان': 'BT',
  'بوتسوانا': 'BW',
  'بوركينا فاسو': 'BF',
  'بوروندي': 'BI',
  'بولندا': 'PL',
  'بوليفيا': 'BO',
  'بيرو': 'PE',
  'بيلاروسيا': 'BY',
  'تايلاند': 'TH',
  'تايوان': 'TW',
  'ترينيداد وتوباغو': 'TT',
  'تركمانستان': 'TM',
  'تركيا': 'TR',
  'تشاد': 'TD',
  'تشيلي': 'CL',
  'تنزانيا': 'TZ',
  'توغو': 'TG',
  'تونس': 'TN',
  'جامايكا': 'JM',
  'جرينلاند': 'GL',
  'جمهورية الدومينيكان': 'DO',
  'جنوب أفريقيا': 'ZA',
  'جنوب السودان': 'SS',
  'جورجيا': 'GE',
  'جيبوتي': 'DJ',
  'رواندا': 'RW',
  'رومانيا': 'RO',
  'روسيا': 'RU',
  'زامبيا': 'ZM',
  'زيمبابوي': 'ZW',
  'سانت لوسيا': 'LC',
  'سري لانكا': 'LK',
  'سلوفاكيا': 'SK',
  'سلوفينيا': 'SI',
  'سنغافورة': 'SG',
  'سوريا': 'SY',
  'سويسرا': 'CH',
  'سيراليون': 'SL',
  'سيشل': 'SC',
  'صربيا': 'RS',
  'عمان': 'OM',
  'غابون': 'GA',
  'غامبيا': 'GM',
  'غانا': 'GH',
  'غواتيمالا': 'GT',
  'غيانا': 'GY',
  'غينيا': 'GN',
  'غينيا الاستوائية': 'GQ',
  'غينيا بيساو': 'GW',
  'فانواتو': 'VU',
  'فرنسا': 'FR',
  'فلسطين': 'PS',
  'فنزويلا': 'VE',
  'فنلندا': 'FI',
  'فيتنام': 'VN',
  'فيجي': 'FJ',
  'قبرص': 'CY',
  'قطر': 'QA',
  'قيرغيزستان': 'KG',
  'كازاخستان': 'KZ',
  'كرواتيا': 'HR',
  'كمبوديا': 'KH',
  'كندا': 'CA',
  'كوبا': 'CU',
  'كوت ديفوار': 'CI',
  'كوريا الجنوبية': 'KR',
  'كوريا الشمالية': 'KP',
  'كوستاريكا': 'CR',
  'كولومبيا': 'CO',
  'كوسوفو': 'XK',
  'كينيا': 'KE',
  'لاتفيا': 'LV',
  'لاوس': 'LA',
  'لبنان': 'LB',
  'لوكسمبورغ': 'LU',
  'ليبيا': 'LY',
  'ليبيريا': 'LR',
  'ليتوانيا': 'LT',
  'ليختنشتاين': 'LI',
  'ليسوتو': 'LS',
  'مالطا': 'MT',
  'مالي': 'ML',
  'ماليزيا': 'MY',
  'مدغشقر': 'MG',
  'مصر': 'EG',
  'مقدونيا الشمالية': 'MK',
  'ملاوي': 'MW',
  'موريتانيا': 'MR',
  'موريشيوس': 'MU',
  'موزمبيق': 'MZ',
  'مولدوفا': 'MD',
  'موناكو': 'MC',
  'منغوليا': 'MN',
  'ميانمار': 'MM',
  'ناميبيا': 'NA',
  'نيبال': 'NP',
  'النيجر': 'NE',
  'نيجيريا': 'NG',
  'نيكاراغوا': 'NI',
  'نيوزيلندا': 'NZ',
  'هايتي': 'HT',
  'هندوراس': 'HN',
  'هولندا': 'NL',
  'هونغ كونغ': 'HK',
  'إيرلندا': 'IE',
  'آيسلندا': 'IS',
  'المالديف': 'MV',
  'إثيوبيا': 'ET',
  'إريتريا': 'ER',
  'أنغولا': 'AO',
  'أندورا': 'AD',
  'الباهاما': 'BS',
  'الرأس الأخضر': 'CV',
  'الفاتيكان': 'VA',
  'الكونغو الديمقراطية': 'CD',
  'إسواتيني': 'SZ',
  'أفريقيا الوسطى': 'CF',
  'أنتيغوا وباربودا': 'AG',
  'بابوا غينيا الجديدة': 'PG',
  'بالاو': 'PW',
  'باربادوس': 'BB',
  'بروناي': 'BN',
  'بليز': 'BZ',
  'بنين': 'BJ',
  'تيمور الشرقية': 'TL',
  'توفالو': 'TV',
  'تونغا': 'TO',
  'جزر القمر': 'KM',
  'جزر سليمان': 'SB',
  'جزر مارشال': 'MH',
  'دومينيكا': 'DM',
  'ساموا': 'WS',
  'سان مارينو': 'SM',
  'سانت فنسنت والغرينادين': 'VC',
  'سانت كيتس ونيفيس': 'KN',
  'ساو تومي وبرينسيب': 'ST',
  'سورينام': 'SR',
  'طاجيكستان': 'TJ',
  'غرينادا': 'GD',
  'كيريباتي': 'KI',
  'ماكاو': 'MO',
  'ميكرونيزيا': 'FM',
  'ناورو': 'NR',
};

export type CountryOption = { name: string; code: string; flag: string };

export const COUNTRY_OPTIONS: CountryOption[] = COUNTRIES.map((name) => {
  const code = COUNTRY_CODES[name] ?? '';
  return { name, code, flag: code ? flagFromCode(code) : '🏳️' };
});

export const FLAG_BY_NAME: Record<string, string> = Object.fromEntries(
  COUNTRY_OPTIONS.map((c) => [c.name, c.flag])
);

const nameKey = (name: string) => foldArabic(name).replace(/\s+/g, ' ').trim();

const BY_KEY = new Map(COUNTRY_OPTIONS.map((c) => [nameKey(c.name), c.name]));

// Other names people and Google use for a country on our list. The same list,
// folded, is in public.country_key (migration 0098).
const OTHER_NAMES: Record<string, string> = {
  'المملكة العربية السعودية': 'السعودية',
  'الولايات المتحدة': 'الولايات المتحدة الأمريكية',
  أمريكا: 'الولايات المتحدة الأمريكية',
  الإمارات: 'الإمارات العربية المتحدة',
  بريطانيا: 'المملكة المتحدة',
  إنجلترا: 'المملكة المتحدة',
  'سلطنة عمان': 'عمان',
  البوسنة: 'البوسنة والهرسك',
  'جمهورية التشيك': 'التشيك',
  تشيكيا: 'التشيك',
  'جزر المالديف': 'المالديف',
  السيشل: 'سيشل',
  'جزر سيشل': 'سيشل',
  قرغيزستان: 'قيرغيزستان',
  قيرغيستان: 'قيرغيزستان',
  'ساحل العاج': 'كوت ديفوار',
  غرينلاند: 'جرينلاند',
  الغابون: 'غابون',
  'جمهورية الكونغو الديمقراطية': 'الكونغو الديمقراطية',
  'جمهورية الكونغو': 'الكونغو',
  'جمهورية أفريقيا الوسطى': 'أفريقيا الوسطى',
  'جزر البهاما': 'الباهاما',
  'كاب فيردي': 'الرأس الأخضر',
  'مدينة الفاتيكان': 'الفاتيكان',
  موريشيس: 'موريشيوس',
  بيلاروس: 'بيلاروسيا',
  كوريا: 'كوريا الجنوبية',
};
for (const [other, name] of Object.entries(OTHER_NAMES)) BY_KEY.set(nameKey(other), name);

const lastPart = (region: string) => region.split(/[،,]/).pop()?.trim() ?? '';

/** The country on our list that `region` names, or null. Google writes it as
 * «تكساس، الولايات المتحدة» and a person as «اسبانيا»: both are one country
 * whichever way it was added. */
function listedCountry(region: string | null | undefined): string | null {
  if (!region?.trim()) return null;
  const last = nameKey(lastPart(region));
  const exact = BY_KEY.get(last) ?? BY_KEY.get(nameKey(region));
  if (exact) return exact;
  // «جمهورية تركيا»: the longest name found as whole words.
  let best: string | null = null;
  let length = 0;
  for (const [key, name] of BY_KEY) {
    if (key.length > length && ` ${last} `.includes(` ${key} `)) {
      best = name;
      length = key.length;
    }
  }
  return best;
}

/** One spelling for a country, to save and to count by. A name that isn't on
 * the list stays as it was written. */
export function canonicalCountry(region: string | null | undefined): string | null {
  return listedCountry(region) ?? (lastPart(region ?? '') || null);
}

export function flagForRegion(region: string): string | null {
  const name = listedCountry(region);
  return name ? FLAG_BY_NAME[name] : null;
}
