export type RegionCountry = {
  code: string;
  /** What trips there are counted in, from data/currencies. */
  currency: string;
  name: string;
  flag: string;
};

export const REGION_COUNTRIES: RegionCountry[] = [
  { code: 'SA', currency: 'SAR', name: 'السعودية', flag: '🇸🇦' },
  { code: 'AE', currency: 'AED', name: 'الإمارات', flag: '🇦🇪' },
  { code: 'KW', currency: 'KWD', name: 'الكويت', flag: '🇰🇼' },
  { code: 'BH', currency: 'BHD', name: 'البحرين', flag: '🇧🇭' },
  { code: 'QA', currency: 'QAR', name: 'قطر', flag: '🇶🇦' },
  { code: 'OM', currency: 'OMR', name: 'عُمان', flag: '🇴🇲' },
];

export const DEFAULT_REGION_COUNTRY_CODE = 'SA';
