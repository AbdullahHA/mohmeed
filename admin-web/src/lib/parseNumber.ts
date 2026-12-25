/**
 * Reads a number typed on an Arabic or English keyboard ("٢٤٫٧١", "24,71").
 * Returns null when the text is not a number.
 */
export function parseNumber(text: string): number | null {
  const normalized = text
    .trim()
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[٫,،]/g, '.')
    .replace(/[\u200e\u200f]/g, '');
  if (!normalized) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}
