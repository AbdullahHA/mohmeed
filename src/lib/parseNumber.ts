/** Text someone typed with ٠-٩, with the digits the app shows everywhere. */
export function westernDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/** Reads a number typed on an Arabic or English keyboard (٢٥٠٫٥ or 250.5).
 * Returns null when the text isn't a number. */
export function parseNumber(text: string): number | null {
  const normalized = westernDigits(text)
    .replace(/٫/g, '.')
    // "250,5" is a decimal, "1,250" is a thousand.
    .replace(/^(\s*\d+)[,،](\d{1,2}\s*)$/, '$1.$2')
    .replace(/[٬,،\s]/g, '');
  if (!/^\d*\.?\d+$|^\d+\.$/.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}
