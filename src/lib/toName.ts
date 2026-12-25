/** "in" joined to a name: بالعلا، بجدة، في Dubai. */
export function inName(name: string): string {
  return /^[\u0621-\u064a]/.test(name) ? `ب${name}` : `في ${name}`;
}

/** "to" joined to a name the way it's written: للعلا، لجدة، لـ Dubai. */
export function toName(name: string): string {
  if (name.startsWith('ال')) return `لل${name.slice(2)}`;
  return /^[\u0621-\u064a]/.test(name) ? `ل${name}` : `لـ ${name}`;
}
