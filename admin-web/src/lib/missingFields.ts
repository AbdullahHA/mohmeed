/** "ناقص: الاسم، الوجهة" for the empty ones, or null when all are filled. */
export function missingFields(fields: Record<string, string>): string | null {
  const missing = Object.keys(fields).filter((label) => !fields[label].trim());
  return missing.length > 0 ? `ناقص: ${missing.join('، ')}` : null;
}
