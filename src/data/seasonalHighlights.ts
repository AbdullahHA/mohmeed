export type SeasonalHighlight = {
  id: string;
  label: string;
  emoji: string;
  color: string;
  destinationId: string;
};

export const seasonalHighlights: SeasonalHighlight[] = [
  { id: 'sh-winter-fest', label: 'مهرجان شتاء العلا', emoji: '🎆', color: '#e07b24', destinationId: 'alula' },
  { id: 'sh-diving-season', label: 'موسم الغوص بالأحمر', emoji: '🤿', color: '#2a55d8', destinationId: 'redsea' },
  { id: 'sh-boulevard', label: 'فعاليات بوليفارد الرياض', emoji: '🎡', color: '#2a55d8', destinationId: 'riyadh' },
  { id: 'sh-corniche', label: 'أمسيات كورنيش جدة', emoji: '🌊', color: '#e07b24', destinationId: 'jeddah' },
  { id: 'sh-abha-cool', label: 'طقس أبها المنعش', emoji: '⛰️', color: '#1f9d63', destinationId: 'abha' },
  { id: 'sh-marbella-summer', label: 'صيف ماربيا', emoji: '☀️', color: '#ab5637', destinationId: 'marbella' },
];
