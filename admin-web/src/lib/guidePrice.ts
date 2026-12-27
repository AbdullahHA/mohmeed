import { westernDigits } from './parseNumber';

/** The guide's price the way the app shows it (guidePrice in the app's src/lib/tourGuides.ts). */
export function guidePrice(label: string): string {
  const price = westernDigits(label.trim());
  return /^[\d.,]+$/.test(price) ? `${price} ريال` : price;
}
