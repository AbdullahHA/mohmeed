/** Arabic digits as Western ones, which is how the app shows every number. */
export function westernDigits(text: string): string {
  return text.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

/**
 * Reads a number typed on an Arabic or English keyboard ("٢٤٫٧١", "24,71").
 * Returns null when the text is not a number.
 */
export function parseNumber(text: string): number | null {
  const normalized = westernDigits(text.trim())
    .replace(/[٫,،]/g, '.')
    .replace(/[\u200e\u200f]/g, '');
  if (!normalized) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}
