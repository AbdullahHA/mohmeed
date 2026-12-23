/** Reads a number typed on an Arabic or English keyboard (٢٥٠٫٥ or 250.5).
 * Returns null when the text isn't a number. */
export function parseNumber(text: string): number | null {
  const normalized = text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/[٬,،\s]/g, '');
  if (!/^\d*\.?\d+$|^\d+\.$/.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}
