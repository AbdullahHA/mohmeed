export type SeasonalHighlight = {
  id: string;
  label: string;
  /** Null shows the destination's own photo. */
  imageUrl: string | null;
  destinationId: string;
  /** Months it shows in, 1-12. Empty means all year. */
  months: number[];
};

// Shown until the dashboard's list loads (table seasonal_highlights, same six
// as the seed in 0083).
export const seasonalHighlights: SeasonalHighlight[] = [
  { id: 'sh-winter-fest', label: 'مهرجان شتاء العلا', imageUrl: null, destinationId: 'alula', months: [12, 1, 2, 3] },
  { id: 'sh-boulevard', label: 'فعاليات بوليفارد الرياض', imageUrl: null, destinationId: 'riyadh', months: [10, 11, 12, 1, 2, 3] },
  { id: 'sh-corniche', label: 'أمسيات كورنيش جدة', imageUrl: null, destinationId: 'jeddah', months: [11, 12, 1, 2, 3, 4] },
  { id: 'sh-diving-season', label: 'موسم الغوص بالأحمر', imageUrl: null, destinationId: 'redsea', months: [] },
  { id: 'sh-abha-cool', label: 'طقس أبها المنعش', imageUrl: null, destinationId: 'abha', months: [5, 6, 7, 8, 9] },
  { id: 'sh-marbella-summer', label: 'صيف ماربيا', imageUrl: null, destinationId: 'marbella', months: [5, 6, 7, 8, 9] },
];
