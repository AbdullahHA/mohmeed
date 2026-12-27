/** What to call someone: "سارة العتيبي" is سارة, and "أم محمد" and "عبد الله" stay whole. */
export function firstName(name: string): string {
  const [first, second] = name.trim().split(/\s+/);
  return second && /^(?:[أا]م|[أا]بو|عبد|[أا]مة|د\.?|م\.|[أا]\.)$/.test(first) ? `${first} ${second}` : first;
}
