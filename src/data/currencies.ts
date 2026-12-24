export type Currency = {
  code: string;
  name: string;
  flag: string;
  symbol: string;
};

export const CURRENCIES: Currency[] = [
  { code: 'SAR', name: 'ريال سعودي', flag: '🇸🇦', symbol: 'ر.س' },
  { code: 'AED', name: 'درهم إماراتي', flag: '🇦🇪', symbol: 'د.إ' },
  { code: 'QAR', name: 'ريال قطري', flag: '🇶🇦', symbol: 'ر.ق' },
  { code: 'KWD', name: 'دينار كويتي', flag: '🇰🇼', symbol: 'د.ك' },
  { code: 'BHD', name: 'دينار بحريني', flag: '🇧🇭', symbol: 'د.ب' },
  { code: 'USD', name: 'دولار أمريكي', flag: '🇺🇸', symbol: '$' },
  { code: 'EUR', name: 'يورو', flag: '🇪🇺', symbol: '€' },
  { code: 'GBP', name: 'جنيه إسترليني', flag: '🇬🇧', symbol: '£' },
  { code: 'EGP', name: 'جنيه مصري', flag: '🇪🇬', symbol: 'ج.م' },
  { code: 'INR', name: 'روبية هندية', flag: '🇮🇳', symbol: '₹' },
  { code: 'OMR', name: 'ريال عماني', flag: '🇴🇲', symbol: 'ر.ع' },
];

/** What a trip's expenses can be in: the ones above and where people here travel most. */
export const TRIP_CURRENCIES: Currency[] = [
  ...CURRENCIES,
  { code: 'TRY', name: 'ليرة تركية', flag: '🇹🇷', symbol: '₺' },
  { code: 'MYR', name: 'رينغيت ماليزي', flag: '🇲🇾', symbol: 'RM' },
  { code: 'THB', name: 'بات تايلندي', flag: '🇹🇭', symbol: '฿' },
  { code: 'IDR', name: 'روبية إندونيسية', flag: '🇮🇩', symbol: 'Rp' },
  { code: 'GEL', name: 'لاري جورجي', flag: '🇬🇪', symbol: '₾' },
  { code: 'AZN', name: 'مانات أذربيجاني', flag: '🇦🇿', symbol: '₼' },
  { code: 'CHF', name: 'فرنك سويسري', flag: '🇨🇭', symbol: 'CHF' },
  { code: 'JPY', name: 'ين ياباني', flag: '🇯🇵', symbol: '¥' },
];

export const DEFAULT_CURRENCY_CODE = 'SAR';
